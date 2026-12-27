"""End-to-end agent flow, Gate 3, documents, review and JSON persistence."""

import json

from fastapi.testclient import TestClient

from src.backend.closure_gate import REQUIRED_OUTPUT_FIELDS, validate_output
from src.backend.json_store import JsonStoreError, read_json, write_json
from src.backend.main import create_app
from tests.conftest import create_fictional_case

BASE_OUTPUT = {
    "case_id": "CASE-X",
    "intent": "search_evidence",
    "status": "completed",
    "selected_tool": "search_case_evidence",
    "summary": "Simulated search completed.",
    "claims": [],
    "source_refs": [],
    "execution_history": [{"tool_name": "search_case_evidence", "status": "completed", "simulated": True}],
    "approval_required": False,
    "clarification_requested": False,
}


def _output(case_id, **overrides):
    data = dict(BASE_OUTPUT)
    data["case_id"] = case_id
    data.update(overrides)
    return data


def test_closure_gate_rejects_unsupported_claims_and_invalid_refs():
    valid_ids = {"CDR-0003", "CAF-0003"}
    assert validate_output(_output("CASE-X"), case_id="CASE-X", valid_source_ids=valid_ids).status == "passed"

    bad_claim = _output(
        "CASE-X",
        claims=[{"statement": "Fictional subscriber is guilty.", "supported": True, "source_ids": ["CDR-9999"]}],
    )
    decision = validate_output(bad_claim, case_id="CASE-X", valid_source_ids=valid_ids)
    assert decision.passed is False
    assert decision.status == "rejected"
    assert decision.unsupported_claims[0]["reason"] == "invalid_or_cross_case_source_ids"

    no_ref = _output(
        "CASE-X",
        claims=[{"statement": "Unbacked factual statement.", "supported": True, "source_ids": []}],
    )
    assert validate_output(no_ref, case_id="CASE-X", valid_source_ids=valid_ids).status == "rejected"

    cross_case = _output("CASE-Y")
    assert validate_output(cross_case, case_id="CASE-X", valid_source_ids=valid_ids).status == "rejected"

    missing = {k: v for k, v in BASE_OUTPUT.items() if k != "summary"}
    assert validate_output(missing, case_id="CASE-X", valid_source_ids=valid_ids).missing_fields == ["summary"]
    assert "summary" in REQUIRED_OUTPUT_FIELDS


def test_closure_gate_marks_incomplete_results():
    decision = validate_output(
        _output("CASE-X", status="incomplete", clarification_requested=True),
        case_id="CASE-X", valid_source_ids=set(),
    )
    assert decision.passed is True
    assert decision.status == "incomplete"
    assert decision.incomplete_reasons


def test_chat_search_and_clarification_for_ambiguous_number(config, io_headers, client):
    case_id = create_fictional_case(client, io_headers)
    response = client.post(
        f"/cases/{case_id}/chat",
        json={"instruction": "Search evidence for 9000011111"},
        headers=io_headers,
    )
    body = response.json()
    assert body["status"] == "incomplete"
    assert body["clarification_requested"] is True
    assert len(body["clarification"]["candidates"]) == 2
    assert body["gates"]["gate_1_sanity"]["status"] == "passed_with_warnings"
    assert body["gates"]["gate_2_action"]["allowed"] is True
    assert body["gates"]["gate_3_closure"]["status"] == "incomplete"
    assert body["execution_history"][0]["simulated"] is True
    assert len(body["source_refs"]) == 6  # ambiguous matches still shown as source references
    assert body["claims"] == []


def test_chat_unrecognised_instruction_requests_clarification(config, io_headers, client):
    case_id = create_fictional_case(client, io_headers)
    body = client.post(
        f"/cases/{case_id}/chat",
        json={"instruction": "Do something mysterious"},
        headers=io_headers,
    ).json()
    assert body["clarification_requested"] is True
    assert body["intent"] == "clarification_required"
    assert body["execution_history"] == []


def test_notice_draft_creation_edit_and_io_review(config, io_headers, admin_headers, client):
    case_id = create_fictional_case(client, io_headers)
    chat = client.post(
        f"/cases/{case_id}/chat",
        json={"instruction": "Draft a notice for the operator associated with 9000022222"},
        headers=io_headers,
    ).json()
    assert chat["status"] == "completed"
    assert chat["approval_required"] is True
    assert chat["gates"]["gate_3_closure"]["status"] == "passed"
    assert len(chat["execution_history"]) == 2
    assert all(t["simulated"] is True for t in chat["execution_history"])
    assert chat["execution_history"][-1]["status"] == "awaiting_io_review"

    documents = client.get(f"/cases/{case_id}/documents", headers=io_headers).json()["documents"]
    assert len(documents) == 1
    draft = documents[0]
    doc_id = draft["document_id"]
    assert draft["status"] == "awaiting_io_review"
    assert draft["sent"] is False
    assert draft["legally_valid"] is False
    assert draft["recipient_candidate"]["subscriber_name"] == "Fictional Subscriber B"
    assert "CAF-0003" in draft["source_ids"]
    assert "NOT LEGALLY VALID" in draft["body"]

    edited = client.patch(
        f"/documents/{doc_id}",
        json={"new_body": draft["body"] + "\nSimulated IO edit."},
        headers=io_headers,
    ).json()["document"]
    assert edited["version"] == 2
    assert len(edited["versions"]) == 2

    # Same IO cannot self-approve; Admin (different user) can approve.
    self_review = client.post(
        f"/documents/{doc_id}/review", json={"decision": "approve"}, headers=io_headers
    )
    assert self_review.status_code == 400
    approved = client.post(
        f"/documents/{doc_id}/review",
        json={"decision": "approve", "notes": "Fictional approval"},
        headers=admin_headers,
    )
    assert approved.status_code == 200
    assert approved.json()["document"]["status"] == "approved"
    assert approved.json()["document"]["review"]["notice_sent"] is False
    assert approved.json()["document"]["review"]["legally_valid"] is False
    second_review = client.post(
        f"/documents/{doc_id}/review", json={"decision": "reject"}, headers=admin_headers
    )
    assert second_review.status_code == 400


def test_direct_document_creation_rejects_ambiguous_recipient(config, io_headers, client):
    case_id = create_fictional_case(client, io_headers)
    response = client.post(
        f"/cases/{case_id}/documents", json={"phone": "9000011111"}, headers=io_headers
    )
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "ambiguous_recipient"


def test_activity_events_have_required_fields_and_are_case_scoped(config, io_headers, client):
    case_a = create_fictional_case(client, io_headers, title="Activity A")
    case_b = create_fictional_case(client, io_headers, title="Activity B", folder_ref="CASE_FOLDER_FICTIONAL_2")
    client.post(f"/cases/{case_a}/chat", json={"instruction": "Search evidence for 9000022222"}, headers=io_headers)
    events = client.get(f"/cases/{case_a}/activity", headers=io_headers).json()["events"]
    assert events
    for event in events:
        assert {"event_id", "case_id", "user_id", "event_type", "timestamp", "outcome"} <= set(event)
        assert event["case_id"] == case_a
    types = {e["event_type"] for e in events}
    assert {"case_creation", "agent_instruction", "tool_selection", "gate_decision", "simulated_execution_result", "memory_update"} <= types
    events_b = client.get(f"/cases/{case_b}/activity", headers=io_headers).json()["events"]
    assert events_b and all(e["case_id"] == case_b for e in events_b)
    assert all(e["case_id"] == case_a for e in events)


def test_json_persistence_survives_app_restart(config, io_headers, client):
    case_id = create_fictional_case(client, io_headers)
    client.post(f"/cases/{case_id}/chat", json={"instruction": "Search evidence for 9000022222"}, headers=io_headers)
    client.post(f"/cases/{case_id}/documents", json={"phone": "9000022222"}, headers=io_headers)

    new_client = TestClient(create_app(config))
    login = new_client.post("/auth/login", json={"username": "io.test", "password": "fictional-demo-pass"})
    headers = {"Authorization": f"Bearer {login.json()['access_token']}"}
    cases = new_client.get("/cases", headers=headers).json()["cases"]
    assert any(c["case_id"] == case_id for c in cases)
    assert new_client.get(f"/cases/{case_id}/memory", headers=headers).json()["slices"]
    assert len(new_client.get(f"/cases/{case_id}/documents", headers=headers).json()["documents"]) == 1
    assert new_client.get(f"/cases/{case_id}/activity", headers=headers).json()["events"]


def test_api_error_responses_and_case_reopen(config, io_headers, admin_headers, client):
    assert client.get("/cases").status_code == 401
    assert client.get("/health").status_code == 200
    assert client.get("/cases/CASE-DOES-NOT-EXIST", headers=io_headers).status_code == 404
    assert client.post("/cases", json={"title": ""}, headers=io_headers).status_code == 422

    case_id = create_fictional_case(client, io_headers)
    selected = client.post(f"/cases/{case_id}/select", headers=io_headers)
    assert selected.status_code == 200
    opened = client.get(f"/cases/{case_id}", headers=io_headers).json()["case"]
    assert opened["is_active"] is True
    updated = client.patch(f"/cases/{case_id}", json={"description": "Fictional update"}, headers=io_headers).json()["case"]
    assert updated["description"] == "Fictional update"
    reopened = client.post(
        f"/cases/{case_id}/reopen", json={"reason": "Fictional new lead"}, headers=io_headers
    ).json()["case"]
    assert reopened["status"] == "reopened"
    assert reopened["reopen_count"] == 1
    assert reopened["reopen_history"][0]["reason"] == "Fictional new lead"


def test_select_case_requires_assignment(config, io_headers, client):
    # Case is assigned to someone else; IO must not be able to select it.
    other = client.post(
        "/cases",
        json={"title": "Other", "fir_number": "FIR_X", "assigned_io": "USR-OTHER",
              "folder_ref": "CASE_FOLDER_OTHER", "case_tags": ["FIR_X"]},
        headers=io_headers,
    ).json()["case"]["case_id"]
    response = client.post(f"/cases/{other}/select", headers=io_headers)
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "unauthorized"


def test_list_cases_is_scoped_to_assigned_io(config, io_headers, admin_headers, client):
    own = create_fictional_case(client, io_headers, title="Mine")
    other = client.post(
        "/cases",
        json={"title": "Other", "fir_number": "FIR_X", "assigned_io": "USR-OTHER",
              "folder_ref": "CASE_FOLDER_OTHER", "case_tags": ["FIR_X"]},
        headers=io_headers,
    ).json()["case"]["case_id"]
    io_cases = [c["case_id"] for c in client.get("/cases", headers=io_headers).json()["cases"]]
    admin_cases = [c["case_id"] for c in client.get("/cases", headers=admin_headers).json()["cases"]]
    assert own in io_cases
    assert other not in io_cases
    assert own in admin_cases and other in admin_cases


def test_atomic_json_store_rejects_path_traversal(config, tmp_path):
    payload = {"safe": True}
    write_json(tmp_path / "safe.json", payload, root=tmp_path)
    assert read_json(tmp_path / "safe.json", root=tmp_path) == payload
    assert json.loads((tmp_path / "safe.json").read_text(encoding="utf-8")) == payload
    try:
        write_json(tmp_path / ".." / "escape.json", payload, root=tmp_path)
        assert False, "expected JsonStoreError"
    except JsonStoreError as exc:
        assert "escapes" in str(exc)
