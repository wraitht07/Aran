"""Gate 2 action authorization and bounded execution limits."""

from fastapi.testclient import TestClient

from src.backend.action_gate import ActionGate, FORBIDDEN_TOOLS
from src.backend.agent.tool_call import ToolOrchestrator, TransientToolFailure
from src.backend.agent.workflow import BoundedWorkflow
from src.backend.auth import DemoUser
from src.backend.main import create_app
from tests.conftest import create_fictional_case

IO = DemoUser("USR-IO-01", "io.test", "IO", "Fictional IO")
ADMIN = DemoUser("USR-ADMIN-01", "admin.test", "Admin", "Fictional Admin")
GUEST = DemoUser("USR-GUEST", "guest.test", "Guest", "Fictional Guest")


def _services(config):
    return create_app(config).state.services


def test_action_gate_blocks_forbidden_and_unknown_tools(config, io_headers, client):
    case_id = create_fictional_case(client, io_headers)
    gate = ActionGate(config, client.app.state.services["case_store"])
    for tool in ("send_notice", "export_sensitive_data", "modify_official_record", "arbitrary_shell"):
        decision = gate.evaluate(
            case_id=case_id, user=IO, tool_name=tool,
            arguments={"phone": "9000022222"}, active_case_id=case_id,
        )
        assert decision.allowed is False
        assert decision.status == "blocked"
        assert decision.reasons
    assert {"send_notice", "export_sensitive_data", "modify_official_record"} <= FORBIDDEN_TOOLS


def test_action_gate_checks_role_active_case_and_arguments(config, io_headers, client):
    case_id = create_fictional_case(client, io_headers)
    other = create_fictional_case(client, io_headers, title="Other", folder_ref="CASE_FOLDER_FICTIONAL_2")
    gate = ActionGate(config, client.app.state.services["case_store"])

    assert gate.evaluate(
        case_id=case_id, user=GUEST, tool_name="search_case_evidence",
        arguments={"phone": "9000022222"}, active_case_id=case_id,
    ).reasons == ["unrecognised_role"]

    assert "requested_case_is_not_active" in gate.evaluate(
        case_id=other, user=IO, tool_name="search_case_evidence",
        arguments={"phone": "9000022222"}, active_case_id=case_id,
    ).reasons

    assert "invalid_phone_argument" in gate.evaluate(
        case_id=case_id, user=IO, tool_name="search_case_evidence",
        arguments={"phone": "not-a-phone"}, active_case_id=case_id,
    ).reasons

    decision = gate.evaluate(
        case_id=case_id, user=IO, tool_name="generate_notice_draft",
        arguments={"phone": "9000022222"}, active_case_id=case_id,
    )
    assert decision.allowed is True
    assert decision.risk_classification == "high"
    assert decision.approval_required is True
    assert decision.consequential is True
    assert decision.status == "awaiting_io_review"


def test_orchestrator_never_executes_forbidden_tool(config, io_headers, client):
    case_id = create_fictional_case(client, io_headers)
    s = client.app.state.services
    orchestrator = s["orchestrator"]
    record = orchestrator.execute(
        user=IO, case_id=case_id, tool_name="send_notice",
        arguments={"phone": "9000022222"},
    )
    assert record.status == "blocked"
    assert record.result is None
    assert record.gate_2["allowed"] is False
    assert record.simulated is True


def test_retry_limit_is_bounded_to_three_attempts(config, io_headers, client):
    case_id = create_fictional_case(client, io_headers)
    s = client.app.state.services
    orchestrator = ToolOrchestrator(
        config,
        case_store=s["case_store"], evidence_store=s["evidence_store"],
        action_gate=s["action_gate"], episodic_memory=s["episodic_memory"],
        document_store=s["document_store"], evidence_memory=s["evidence_memory"],
        activity_log=s["activity_log"], max_attempts=3, timeout_seconds=0.2,
    )
    calls = {"count": 0}

    def always_fail(_args, _user):
        calls["count"] += 1
        raise TransientToolFailure("simulated transient error")

    orchestrator._tool_functions = lambda: {"search_case_evidence": always_fail}
    record = orchestrator.execute(
        user=IO, case_id=case_id, tool_name="search_case_evidence",
        arguments={"phone": "9000022222"},
    )
    assert record.status == "failed"
    assert record.attempts == 3
    assert calls["count"] == 3
    assert "retry_limit_reached" in record.error


def test_retry_succeeds_on_second_attempt(config, io_headers, client):
    case_id = create_fictional_case(client, io_headers)
    s = client.app.state.services
    orchestrator = s["orchestrator"]
    calls = {"count": 0}

    # Keep the real implementation as fallback.
    original = orchestrator._tool_functions()["search_case_evidence"]

    def wrapped(args, user):
        calls["count"] += 1
        if calls["count"] == 1:
            raise TransientToolFailure("first attempt failed")
        return original(args, user)

    orchestrator._tool_functions = lambda: {"search_case_evidence": wrapped}
    record = orchestrator.execute(
        user=IO, case_id=case_id, tool_name="search_case_evidence",
        arguments={"phone": "9000022222"},
    )
    assert record.status == "completed"
    assert record.attempts == 2
    assert calls["count"] == 2


def test_tool_timeout_enforced_without_hanging(config, io_headers, client):
    case_id = create_fictional_case(client, io_headers)
    s = client.app.state.services
    orchestrator = ToolOrchestrator(
        config,
        case_store=s["case_store"], evidence_store=s["evidence_store"],
        action_gate=s["action_gate"], episodic_memory=s["episodic_memory"],
        document_store=s["document_store"], evidence_memory=s["evidence_memory"],
        activity_log=s["activity_log"], max_attempts=2, timeout_seconds=0.05,
    )

    def slow(_args, _user):
        import time
        time.sleep(0.3)
        return {"result": {}, "source_refs": []}

    orchestrator._tool_functions = lambda: {"search_case_evidence": slow}
    record = orchestrator.execute(
        user=IO, case_id=case_id, tool_name="search_case_evidence",
        arguments={"phone": "9000022222"},
    )
    assert record.status == "failed"
    assert record.attempts == 2
    assert "retry_limit_reached" in record.error


def test_max_action_cycles_limits_workflow(config, io_headers, client):
    limited = config.__class__(
        **{**config.__dict__, "max_action_cycles": 1}
    )
    limited_app = create_app(limited)
    limited_client = TestClient(limited_app)
    login = limited_client.post("/auth/login", json={"username": "io.test", "password": "fictional-demo-pass"})
    headers = {"Authorization": f"Bearer {login.json()['access_token']}"}
    case_id = create_fictional_case(limited_client, headers)
    response = limited_client.post(
        f"/cases/{case_id}/chat",
        json={"instruction": "Draft a notice for 9000022222"},
        headers=headers,
    )
    body = response.json()
    assert body["cycles_used"] <= 1
    assert len(body["execution_history"]) <= 1
    assert body["max_action_cycles"] == 1
