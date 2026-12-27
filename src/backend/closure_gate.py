"""Gate 3 — deterministic validation of tool/agent outputs before returning.

No factual statement is allowed to carry `supported: true` unless every cited
source_id is a valid evidence identifier bound to the active case.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
from typing import Any

REQUIRED_OUTPUT_FIELDS = [
    "case_id", "intent", "status", "selected_tool", "summary",
    "claims", "source_refs", "execution_history",
    "approval_required", "clarification_requested",
]
ALLOWED_OUTPUT_STATUSES = {"completed", "incomplete", "blocked", "failed"}
ALLOWED_TOOL_STATUSES = {
    "planned", "validating", "simulated_execution", "completed",
    "awaiting_io_review", "blocked", "failed",
}


@dataclass
class ClosureDecision:
    gate: str = "gate_3_closure"
    passed: bool = False
    status: str = "rejected"
    missing_fields: list[str] = field(default_factory=list)
    invalid_source_refs: list[str] = field(default_factory=list)
    unsupported_claims: list[dict[str, Any]] = field(default_factory=list)
    incomplete_reasons: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    source_refs_valid: bool = False
    policy_version: str = "aran-closure-gate-1.0"

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


def validate_output(
    payload: dict[str, Any],
    *,
    case_id: str,
    valid_source_ids: set[str],
) -> ClosureDecision:
    decision = ClosureDecision()
    if not isinstance(payload, dict):
        decision.incomplete_reasons.append("output_is_not_an_object")
        return decision

    decision.missing_fields = [
        field_name for field_name in REQUIRED_OUTPUT_FIELDS if field_name not in payload
    ]
    if decision.missing_fields:
        decision.incomplete_reasons.append("missing_required_output_fields")
        return decision

    if payload["case_id"] != case_id:
        decision.incomplete_reasons.append("output_case_id_mismatch")
        return decision
    if payload["status"] not in ALLOWED_OUTPUT_STATUSES:
        decision.incomplete_reasons.append("invalid_output_status")
        return decision
    if not isinstance(payload["claims"], list) or not isinstance(payload["source_refs"], list):
        decision.incomplete_reasons.append("invalid_claims_or_source_refs_type")
        return decision
    if not isinstance(payload["execution_history"], list):
        decision.incomplete_reasons.append("invalid_execution_history_type")
        return decision
    if not isinstance(payload["summary"], str):
        decision.incomplete_reasons.append("invalid_summary_type")
        return decision

    # Validate every source reference against case-bound evidence IDs.
    for ref in payload["source_refs"]:
        if not isinstance(ref, dict) or ref.get("evidence_id") not in valid_source_ids:
            decision.invalid_source_refs.append(str(ref))
    decision.source_refs_valid = not decision.invalid_source_refs

    for claim in payload["claims"]:
        if not isinstance(claim, dict):
            decision.unsupported_claims.append({"claim": claim, "reason": "malformed_claim"})
            continue
        statement = claim.get("statement")
        if not isinstance(statement, str) or not statement.strip():
            decision.unsupported_claims.append({"claim": claim, "reason": "empty_statement"})
            continue
        supported = claim.get("supported")
        if not isinstance(supported, bool):
            decision.unsupported_claims.append({"claim": statement, "reason": "invalid_supported_flag"})
            continue
        if supported:
            ids = claim.get("source_ids") or []
            if not isinstance(ids, list) or not ids:
                decision.unsupported_claims.append(
                    {"claim": statement, "reason": "supported_claim_without_source_ids"}
                )
            else:
                bad = [sid for sid in ids if sid not in valid_source_ids]
                if bad:
                    decision.unsupported_claims.append(
                        {"claim": statement, "reason": "invalid_or_cross_case_source_ids", "bad_ids": bad}
                    )
        elif not claim.get("source_ids"):
            decision.warnings.append("unsupported_statement_present_without_sources")

    for entry in payload["execution_history"]:
        if not isinstance(entry, dict):
            decision.warnings.append("malformed_execution_history_entry")
            continue
        if entry.get("status") not in ALLOWED_TOOL_STATUSES:
            decision.warnings.append("unknown_tool_status_in_history")
        if entry.get("simulated") is not True:
            decision.unsupported_claims.append(
                {"claim": "tool_execution_simulated", "reason": "missing_simulated_marker"}
            )

    if decision.unsupported_claims or decision.invalid_source_refs:
        decision.status = "rejected"
        decision.passed = False
        return decision

    if payload["clarification_requested"] is True or payload.get("missing_information"):
        decision.status = "incomplete"
        decision.incomplete_reasons.append("clarification_or_missing_information")
    elif payload["status"] == "incomplete":
        decision.status = "incomplete"
        decision.incomplete_reasons.append("workflow_reported_incomplete")
    else:
        decision.status = "passed"
    decision.passed = True
    return decision
