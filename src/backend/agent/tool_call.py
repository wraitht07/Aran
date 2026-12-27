"""Simulated tool orchestration for the bounded agent (no real tool execution).

Each tool is a controlled local function over case-bound sample evidence or
case-scoped memory. Every invocation passes through Gate 1 (when evidence is
involved) and Gate 2 before simulated execution, and is explicitly marked
`simulated: true`.
"""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor, TimeoutError as FutureTimeout
from typing import Any, Callable, Optional

from pydantic import BaseModel, Field

from ..action_gate import ActionGate, TOOL_POLICY
from ..activity_log import ActivityLog
from ..case_store import CaseStore
from ..config import BackendConfig
from ..document_store import AmbiguousRecipient, DocumentStore
from ..evidence_memory import EvidenceMemory
from ..evidence_store import EvidenceStore
from .episodic_memory import EpisodicMemory

EVIDENCE_TOOLS = {
    "search_case_evidence", "find_subscriber_details",
    "correlate_cdr_ipdr", "generate_notice_draft",
}


class TransientToolFailure(Exception):
    """Simulated transient failure used to demonstrate bounded retries."""


class ToolExecution(BaseModel):
    tool_name: str
    purpose: str
    case_id: str
    user_id: Optional[str] = None
    arguments: dict[str, Any] = Field(default_factory=dict)
    risk_classification: Optional[str] = None
    status: str
    attempts: int = 0
    max_attempts: int = 3
    simulated: bool = True
    result: Optional[dict[str, Any]] = None
    source_refs: list[dict[str, Any]] = Field(default_factory=list)
    approval_required: bool = False
    clarification_requested: bool = False
    gate_1: Optional[dict[str, Any]] = None
    gate_2: Optional[dict[str, Any]] = None
    status_history: list[dict[str, Any]] = Field(default_factory=list)
    error: Optional[str] = None

    def to_record(self) -> dict[str, Any]:
        return self.model_dump()


class ToolOrchestrator:
    def __init__(
        self,
        config: BackendConfig,
        *,
        case_store: CaseStore,
        evidence_store: EvidenceStore,
        action_gate: ActionGate,
        episodic_memory: EpisodicMemory,
        document_store: DocumentStore,
        evidence_memory: EvidenceMemory,
        activity_log: ActivityLog,
        max_attempts: int | None = None,
        timeout_seconds: float | None = None,
        executor_factory: Callable[[int], Any] | None = None,
    ) -> None:
        self.config = config
        self.case_store = case_store
        self.evidence_store = evidence_store
        self.action_gate = action_gate
        self.episodic_memory = episodic_memory
        self.document_store = document_store
        self.evidence_memory = evidence_memory
        self.activity_log = activity_log
        self.max_attempts = max_attempts if max_attempts is not None else config.max_attempts_per_tool
        self.timeout_seconds = timeout_seconds if timeout_seconds is not None else config.tool_timeout_seconds
        self._executor_factory = executor_factory or (lambda n: ThreadPoolExecutor(max_workers=n))

    def catalog(self) -> list[dict[str, Any]]:
        return self.action_gate.list_tools()

    def catalog_entry(self, tool_name: str) -> dict[str, Any]:
        return TOOL_POLICY.get(tool_name, {"purpose": "Simulated tool", "risk": "unknown"})

    def _status(
        self,
        execution: ToolExecution,
        status: str,
        message: str,
        attempt: int | None = None,
    ) -> None:
        execution.status = status
        execution.status_history.append(
            {"status": status, "attempt": attempt, "message": message, "simulated": True}
        )

    def _run_with_timeout(self, fn: Callable[[], dict[str, Any]]) -> dict[str, Any]:
        with self._executor_factory(1) as pool:
            future = pool.submit(fn)
            return future.result(timeout=self.timeout_seconds)

    def _tool_functions(self) -> dict[str, Callable[[dict[str, Any], Any], dict[str, Any]]]:
        return {
            "search_case_evidence": self._search_case_evidence,
            "find_subscriber_details": self._find_subscriber_details,
            "correlate_cdr_ipdr": self._correlate_cdr_ipdr,
            "retrieve_case_memory": self._retrieve_case_memory,
            "generate_notice_draft": self._generate_notice_draft,
        }

    def _search_case_evidence(self, args: dict[str, Any], user: Any) -> dict[str, Any]:
        lookup = self.evidence_store.lookup(
            args["case_id"],
            phone=args.get("phone"),
            evidence_id=args.get("evidence_id"),
            source_type=args.get("source_type"),
            candidate_id=args.get("candidate_id"),
        )
        self.evidence_memory.record_lookup(
            args["case_id"],
            query=lookup["query"],
            source_ids=[r["evidence_id"] for r in lookup["records"]],
            match_status=lookup["match_status"],
        )
        return {"result": lookup, "source_refs": lookup["source_refs"]}

    def _find_subscriber_details(self, args: dict[str, Any], user: Any) -> dict[str, Any]:
        lookup = self.evidence_store.lookup(
            args["case_id"], phone=args.get("phone"), candidate_id=args.get("candidate_id")
        )
        caf_records = [r for r in lookup["records"] if r["source_type"] == "CAF"]
        caf_refs = [r for r in lookup["source_refs"] if r["source_type"] == "CAF"]
        self.evidence_memory.record_lookup(
            args["case_id"],
            query=lookup["query"],
            source_ids=[r["evidence_id"] for r in caf_records],
            match_status=lookup["match_status"],
            action="subscriber_lookup",
        )
        return {
            "result": {
                "case_id": args["case_id"],
                "lookup_match_status": lookup["match_status"],
                "candidates": lookup["candidates"],
                "caf_records": caf_records,
                "source_refs": caf_refs,
                "warnings": lookup["warnings"],
                "identity_disclaimer": lookup["identity_disclaimer"],
                "clarification_required": lookup["match_status"] == "ambiguous" or len(lookup["candidates"]) != 1,
            },
            "source_refs": caf_refs,
        }

    def _correlate_cdr_ipdr(self, args: dict[str, Any], user: Any) -> dict[str, Any]:
        correlation = self.evidence_store.correlate(args["case_id"], args["phone"])
        lookup = correlation.get("lookup") or {}
        match_status = lookup.get("match_status") or correlation.get("lookup_match_status")
        if match_status == "exact":
            source_ids = [r["evidence_id"] for r in lookup.get("records", [])]
            if not source_ids:
                source_ids = [ref["evidence_id"] for ref in correlation.get("source_refs", [])]
            self.evidence_memory.record_lookup(
                args["case_id"],
                query={"phone": args["phone"]},
                source_ids=source_ids,
                match_status="exact",
                action="cdr_ipdr_correlation",
            )
        return {
            "result": correlation,
            "source_refs": correlation["source_refs"],
        }

    def _retrieve_case_memory(self, args: dict[str, Any], user: Any) -> dict[str, Any]:
        slices = self.episodic_memory.get_case_memory(args["case_id"], limit=args.get("limit", 10))
        source_ids = list(dict.fromkeys(sid for s in slices for sid in s["source_ids"]))
        bound_ids = set(self.evidence_store.bind_case(args["case_id"])["evidence_ids"])
        valid_ids = [sid for sid in source_ids if sid in bound_ids]
        return {
            "result": {
                "case_id": args["case_id"],
                "memory_slices": slices,
                "summary": self.episodic_memory.case_summary(args["case_id"]),
                "source_ids": valid_ids,
                "deterministic_only": True,
                "case_isolated": True,
            },
            "source_refs": [
                {"evidence_id": sid, "source_file": sid.split("-")[0] + ".csv", "source_line": int(sid.split("-")[1])}
                for sid in valid_ids
            ],
        }

    def _generate_notice_draft(self, args: dict[str, Any], user: Any) -> dict[str, Any]:
        lookup = self.evidence_store.lookup(
            args["case_id"], phone=args["phone"], candidate_id=args.get("candidate_id")
        )
        case = self.case_store.get_case(args["case_id"])
        draft = self.document_store.create_draft(
            case_id=args["case_id"],
            phone=args["phone"],
            lookup=lookup,
            created_by=str(getattr(user, "user_id", "unknown")),
            fir_number=case.get("fir_number"),
        )
        return {"result": {"document": draft}, "source_refs": draft["source_refs"]}

    def execute(
        self,
        *,
        user: Any,
        case_id: str,
        tool_name: str,
        arguments: dict[str, Any],
    ) -> ToolExecution:
        policy = TOOL_POLICY.get(tool_name, {})
        arguments = {**arguments, "case_id": case_id}
        execution = ToolExecution(
            tool_name=tool_name,
            purpose=str(policy.get("purpose", "Simulated tool")),
            case_id=case_id,
            user_id=getattr(user, "user_id", None),
            arguments=arguments,
            risk_classification=policy.get("risk"),
            status="planned",
            max_attempts=self.max_attempts,
            approval_required=bool(policy.get("approval_required", False)),
        )
        self._status(execution, "planned", "Tool selected in the visible action plan.")
        self.activity_log.log(
            event_type="tool_selection", case_id=case_id,
            user_id=execution.user_id, outcome="planned",
            details={"tool_name": tool_name, "risk": execution.risk_classification},
        )

        # Gate 1 — evidence validation whenever evidence input is involved.
        if tool_name in EVIDENCE_TOOLS:
            validation = self.evidence_store.validation_summary()
            self._status(execution, "validating", "Gate 1 evaluated evidence files and schemas.")
            execution.gate_1 = {
                "gate": "gate_1_sanity",
                "status": "passed_with_warnings" if all(
                    v["status"] != "rejected" for v in validation.values()
                ) else "rejected",
                "sources": validation,
            }
            self.activity_log.log(
                event_type="gate_decision", case_id=case_id, user_id=execution.user_id,
                outcome=execution.gate_1["status"], details={"gate": "gate_1_sanity", "tool_name": tool_name},
            )
            if execution.gate_1["status"] == "rejected":
                self._status(execution, "blocked", "Gate 1 rejected invalid evidence inputs.")
                execution.error = "gate_1_rejected_evidence"
                self.activity_log.log(
                    event_type="tool_execution", case_id=case_id, user_id=execution.user_id,
                    outcome="blocked", details={"tool_name": tool_name, "reason": execution.error},
                )
                return execution

        # Gate 2 — action authorization (cannot be overridden by the agent).
        # Ensure the case being operated on is the active case so Gate 2 checks
        # the real global state rather than trusting a caller-provided value.
        self.case_store.select_active_case(case_id)
        decision = self.action_gate.evaluate(
            case_id=case_id, user=user, tool_name=tool_name,
            arguments=arguments,
        )
        execution.gate_2 = decision.to_dict()
        execution.risk_classification = decision.risk_classification
        execution.approval_required = decision.approval_required
        self.activity_log.log(
            event_type="gate_decision", case_id=case_id, user_id=execution.user_id,
            outcome=decision.status,
            details={"gate": "gate_2_action", "tool_name": tool_name, "allowed": decision.allowed},
        )
        if not decision.allowed:
            self._status(execution, "blocked", "Gate 2 rejected unauthorized tool request.")
            execution.error = ";".join(decision.reasons)
            execution.clarification_requested = "ambiguous" in execution.error
            self.activity_log.log(
                event_type="tool_execution", case_id=case_id, user_id=execution.user_id,
                outcome="blocked", details={"tool_name": tool_name, "reasons": decision.reasons},
            )
            return execution

        if tool_name not in self._tool_functions():
            self._status(execution, "blocked", "Tool has no controlled simulated implementation.")
            execution.error = "tool_implementation_missing"
            return execution

        fn = self._tool_functions()[tool_name]
        attempts = 0
        while attempts < self.max_attempts:
            attempts += 1
            execution.attempts = attempts
            self._status(execution, "simulated_execution", "Simulated tool execution started.", attempt=attempts)
            try:
                output = self._run_with_timeout(lambda: fn(arguments, user))
                if not isinstance(output, dict) or "result" not in output or "source_refs" not in output:
                    raise TransientToolFailure("malformed_simulated_output")
                execution.result = output["result"]
                execution.source_refs = output["source_refs"]
                final_status = "awaiting_io_review" if execution.approval_required else "completed"
                self._status(execution, final_status, "Simulated tool execution finished.", attempt=attempts)
                self.activity_log.log(
                    event_type="simulated_execution_result", case_id=case_id,
                    user_id=execution.user_id, outcome=final_status,
                    details={"tool_name": tool_name, "attempts": attempts, "source_refs": len(execution.source_refs)},
                )
                return execution
            except AmbiguousRecipient as exc:
                self._status(execution, "blocked", str(exc), attempt=attempts)
                execution.error = "ambiguous_recipient"
                execution.clarification_requested = True
                self.activity_log.log(
                    event_type="simulated_execution_result", case_id=case_id,
                    user_id=execution.user_id, outcome="clarification_requested",
                    details={"tool_name": tool_name, "reason": execution.error},
                )
                return execution
            except (TransientToolFailure, FutureTimeout) as exc:
                if attempts >= self.max_attempts:
                    self._status(execution, "failed", "Retry limit reached.", attempt=attempts)
                    execution.error = f"retry_limit_reached:{type(exc).__name__}"
                    self.activity_log.log(
                        event_type="simulated_execution_result", case_id=case_id,
                        user_id=execution.user_id, outcome="failed",
                        details={"tool_name": tool_name, "attempts": attempts, "reason": execution.error},
                    )
                    return execution
                self.activity_log.log(
                    event_type="tool_retry", case_id=case_id, user_id=execution.user_id,
                    outcome="retry_scheduled",
                    details={"tool_name": tool_name, "attempt": attempts, "reason": type(exc).__name__},
                )
            except Exception as exc:
                self._status(execution, "failed", "Stopped after non-retryable error.", attempt=attempts)
                execution.error = f"{type(exc).__name__}:{exc}"
                self.activity_log.log(
                    event_type="simulated_execution_result", case_id=case_id,
                    user_id=execution.user_id, outcome="failed",
                    details={"tool_name": tool_name, "reason": type(exc).__name__},
                )
                return execution
        return execution
