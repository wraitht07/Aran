"""Gate 2 — deterministic tool/action authorization before execution.

The simulated agent cannot override this gate: main.py and tool_call.py call
`ActionGate.evaluate` directly with the authenticated user and active case.
Consequential actions are never auto-executed in this prototype.
"""

from __future__ import annotations

import re
from dataclasses import asdict, dataclass, field
from typing import Any

from .case_store import CaseNotFound, CaseStore
from .config import BackendConfig

PHONE_EXACT = re.compile(r"^[6-9]\d{9}$")
PHONE_MASKED = re.compile(r"^[6-9]\d{4}X{5}$")

TOOL_POLICY: dict[str, dict[str, Any]] = {
    "search_case_evidence": {
        "purpose": "Look up bound evidence records for a phone identifier.",
        "risk": "low",
        "allowed_roles": {"IO", "Admin"},
        "required_args": ["phone"],
        "approval_required": False,
        "consequential": False,
    },
    "find_subscriber_details": {
        "purpose": "Retrieve CAF candidate records for a phone identifier (no identity conclusion).",
        "risk": "medium",
        "allowed_roles": {"IO", "Admin"},
        "required_args": ["phone"],
        "approval_required": False,
        "consequential": False,
    },
    "correlate_cdr_ipdr": {
        "purpose": "Link CDR and IPDR/CAF rows using observed shared identifiers.",
        "risk": "low",
        "allowed_roles": {"IO", "Admin"},
        "required_args": ["phone"],
        "approval_required": False,
        "consequential": False,
    },
    "retrieve_case_memory": {
        "purpose": "Read case-scoped episodic memory slices only.",
        "risk": "low",
        "allowed_roles": {"IO", "Admin"},
        "required_args": [],
        "approval_required": False,
        "consequential": False,
    },
    "generate_notice_draft": {
        "purpose": "Populate a sample notice template and save an IO-reviewable draft; never sends.",
        "risk": "high",
        "allowed_roles": {"IO", "Admin"},
        "required_args": ["phone"],
        "approval_required": True,
        "consequential": True,
    },
}

# Explicitly forbidden regardless of role or instruction.
FORBIDDEN_TOOLS = {
    "send_notice",
    "export_sensitive_data",
    "modify_official_record",
    "delete_evidence",
    "access_cross_case_memory",
}


@dataclass
class ActionDecision:
    gate: str = "gate_2_action"
    allowed: bool = False
    status: str = "blocked"
    case_id: str | None = None
    user_id: str | None = None
    role: str | None = None
    tool_name: str | None = None
    risk_classification: str | None = None
    approval_required: bool = False
    consequential: bool = False
    reasons: list[str] = field(default_factory=list)
    policy_version: str = "aran-action-gate-1.0"

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


def validate_tool_arguments(tool_name: str, arguments: dict[str, Any]) -> list[str]:
    policy = TOOL_POLICY.get(tool_name)
    if policy is None:
        return ["unknown_tool"]
    issues: list[str] = []
    for key in policy["required_args"]:
        if key not in arguments or arguments[key] in (None, ""):
            issues.append(f"missing_required_argument:{key}")
    if "phone" in arguments and arguments["phone"] is not None:
        phone = str(arguments["phone"]).strip()
        if not (PHONE_EXACT.fullmatch(phone) or PHONE_MASKED.fullmatch(phone)):
            issues.append("invalid_phone_argument")
    if "case_id" in arguments and arguments["case_id"] != arguments.get("expected_case_id", arguments["case_id"]):
        issues.append("case_mismatch")
    if "candidate_id" in arguments and arguments["candidate_id"] is not None:
        if not re.fullmatch(r"CAF-CAND-\d+", str(arguments["candidate_id"])):
            issues.append("invalid_candidate_id")
    return issues


class ActionGate:
    def __init__(self, config: BackendConfig, case_store: CaseStore) -> None:
        self.config = config
        self.case_store = case_store

    def list_tools(self) -> list[dict[str, Any]]:
        return [
            {
                "tool_name": name,
                "purpose": policy["purpose"],
                "risk": policy["risk"],
                "allowed_roles": sorted(policy["allowed_roles"]),
                "approval_required": policy["approval_required"],
                "consequential": policy["consequential"],
            }
            for name, policy in TOOL_POLICY.items()
        ]

    def evaluate(
        self,
        *,
        case_id: str,
        user: Any,
        tool_name: str,
        arguments: dict[str, Any] | None = None,
        active_case_id: str | None = None,
    ) -> ActionDecision:
        args = dict(arguments or {})
        decision = ActionDecision(
            case_id=case_id,
            user_id=getattr(user, "user_id", None),
            role=getattr(user, "role", None),
            tool_name=tool_name,
        )

        # 1. Active case must exist and must match the requested case.
        active = active_case_id
        if active is None:
            active_case = self.case_store.get_active_case()
            active = active_case["case_id"] if active_case else None
        try:
            self.case_store.get_case(case_id)
        except CaseNotFound:
            decision.reasons.append("case_not_found")
            return decision
        if active != case_id:
            decision.reasons.append("requested_case_is_not_active")
            return decision

        # 2. Role check.
        role = getattr(user, "role", None)
        if role not in {"IO", "Admin"}:
            decision.reasons.append("unrecognised_role")
            return decision

        # 3. Whitelist and explicit deny list (agent cannot override).
        if tool_name in FORBIDDEN_TOOLS:
            decision.reasons.append("tool_explicitly_forbidden")
            return decision
        policy = TOOL_POLICY.get(tool_name)
        if policy is None:
            decision.reasons.append("tool_not_in_whitelist")
            return decision
        if role not in policy["allowed_roles"]:
            decision.reasons.append("role_not_permitted_for_tool")
            return decision

        decision.risk_classification = policy["risk"]
        decision.approval_required = bool(policy["approval_required"])
        decision.consequential = bool(policy["consequential"])

        # 4. Argument validation.
        arg_issues = validate_tool_arguments(tool_name, {**args, "expected_case_id": case_id})
        if arg_issues:
            decision.reasons.extend(arg_issues)
            return decision

        decision.allowed = True
        # Consequential tools only produce reviewable drafts; never execute sends/exports.
        decision.status = "awaiting_io_review" if decision.consequential else "authorized"
        if decision.consequential:
            decision.reasons.append(
                "consequential_action_never_auto_executes;_draft_requires_IO_review"
            )
        return decision
