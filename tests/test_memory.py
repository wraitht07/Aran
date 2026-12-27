"""Case-scoped episodic memory behaviour."""

import json

from src.backend.agent.episodic_memory import EpisodicMemory
from src.backend.main import create_app
from fastapi.testclient import TestClient
from tests.conftest import create_fictional_case


def test_slices_store_references_and_deterministic_summary(config):
    memory = EpisodicMemory(config)
    saved = memory.add_slice(
        case_id="CASE-A",
        content="Deterministic note: two CAF candidates for 9000011111.",
        source_ids=["CAF-0002", "CAF-0004", "CAF-0002"],
        memory_type="case_note",
    )
    assert saved["memory_id"].startswith("MEM-")
    assert saved["case_id"] == "CASE-A"
    assert saved["source_ids"] == ["CAF-0002", "CAF-0004"]
    assert saved["created_at"]
    assert saved["memory_type"] == "case_note"
    assert saved["deterministic_summary"] is True

    slices = memory.get_case_memory("CASE-A")
    assert len(slices) == 1
    assert "1 memory slice" in memory.case_summary("CASE-A")


def test_memory_is_strictly_isolated_by_case(config):
    memory = EpisodicMemory(config)
    memory.add_slice(case_id="CASE-A", content="Alpha-only note", source_ids=["CDR-0003"])
    memory.add_slice(case_id="CASE-B", content="Beta-only note", source_ids=["CDR-0004"])
    assert [s["content"] for s in memory.get_case_memory("CASE-A")] == ["Alpha-only note"]
    assert [s["content"] for s in memory.get_case_memory("CASE-B")] == ["Beta-only note"]
    assert memory.get_recent_relevant("CASE-A", keywords=["beta"]) == []
    assert len(memory.get_recent_relevant("CASE-B", keywords=["beta"])) == 1


def test_update_after_workflow_and_no_dataset_dump(config):
    memory = EpisodicMemory(config)
    slice_data = memory.update_after_workflow(
        case_id="CASE-W", workflow_id="WF-TEST-1", intent="search_evidence",
        tool_name="search_case_evidence", status="completed",
        source_ids=["CDR-0003", "IPDR-0002"], approval_required=True,
    )
    assert slice_data["memory_type"] == "workflow_summary"
    assert "WF-TEST-1" in slice_data["content"]
    assert "IO review required" in slice_data["content"]
    assert "BROKEN_ROW" not in config.agent_memory_file.read_text(encoding="utf-8")
    assert "Caller_Number" not in config.agent_memory_file.read_text(encoding="utf-8")


def test_memory_content_limit_rejects_large_dumps(config):
    memory = EpisodicMemory(config)
    try:
        memory.add_slice(case_id="CASE-A", content="X" * 1001)
        assert False, "expected ValueError"
    except ValueError as exc:
        assert "1000" in str(exc)


def test_memory_api_scopes_slices_and_evidence_context(config, io_headers, client):
    case_a = create_fictional_case(client, io_headers, title="Memory A")
    case_b = create_fictional_case(client, io_headers, title="Memory B", folder_ref="CASE_FOLDER_FICTIONAL_2")
    client.post(
        f"/cases/{case_a}/chat",
        json={"instruction": "Search evidence for 9000022222"},
        headers=io_headers,
    )
    a_memory = client.get(f"/cases/{case_a}/memory", headers=io_headers).json()
    b_memory = client.get(f"/cases/{case_b}/memory", headers=io_headers).json()
    assert a_memory["case_isolated"] and b_memory["case_isolated"]
    assert len(a_memory["slices"]) == 1
    assert a_memory["slices"][0]["case_id"] == case_a
    assert b_memory["slices"] == []
    assert a_memory["evidence_context"]["recent_entries"][0]["source_ids"]
    assert config.agent_memory_file.is_file()
    persisted = json.loads(config.agent_memory_file.read_text(encoding="utf-8"))
    assert all(s["case_id"] == case_a for s in persisted["slices"])
