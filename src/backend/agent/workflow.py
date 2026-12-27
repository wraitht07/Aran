"""Deterministic bounded agent workflow (no LLM, no uncontrolled tool chaining).

Produces a visible action plan, runs predefined tool sequences through the
three gates, stops on ambiguity or authorization failure, and updates
case-scoped memory after completed workflows.
"""

from __future__ import annotations

import re
import uuid
from typing import Any

from ..case_store import CaseStore
from ..closure_gate import validate_output
from ..config import BackendConfig
from .tool_call import ToolOrchestrator

INTENT_PATTERNS: list[tuple[str, tuple[str, ...], list[str], str]] = [
    (
        "draft_notice",
        ("draft", "notice", "letter", "template"),
        ["search_case_evidence", "generate_notice_draft"],
        "Instruction requests a reviewable notice draft; first verify evidence, then populate the sample template.",
    ),
    (
        "correlate",
        ("correlate", "link", "compare", "overlap"),
        ["correlate_cdr_ipdr"],
        "Instruction requests linking records through observed shared identifiers.",
    ),
    (
        "subscriber_details",
        ("subscriber", "caf", "operator", "who owns", "holder"),
        ["find_subscriber_details"],
        "Instruction asks about CAF/subscriber candidate records.",
    ),
    (
        "recall_memory",
        ("memory", "previous", "history", "summary", "recall"),
        ["retrieve_case_memory"],
        "Instruction asks for case-scoped episodic memory.",
    ),
    (
        "search_evidence",
        ("search", "evidence", "cdr", "ipdr", "lookup", "find", "records", "phone"),
        ["search_case_evidence"],
        "Instruction asks to look up case-bound evidence records.",
    ),
]

PHONE_TOKEN = re.compile(r"(?<!\d)([6-9]\d{9}|[6-9]\d{4}X{5})(?!\d)")


def detect_intent(instruction: str) -> tuple[str | None, list[str], str | None]:
    text = instruction.lower()
    for intent, keywords, plan, reason in INTENT_PATTERNS:
        if any(word in text for word in keywords):
            return intent, plan, reason
    return None, [], None


def extract_phones(instruction: str) -> list[str]:
    return list(dict.fromkeys(PHONE_TOKEN.findall(instruction)))


class BoundedWorkflow:
    def __init__(
        self,
        config: BackendConfig,
        *,
        case_store: CaseStore,
        orchestrator: ToolOrchestrator,
        evidence_store: Any,
        episodic_memory: Any,
        activity_log: Any,
    ) -> None:
        self.config = config
        self.case_store = case_store
        self.orchestrator = orchestrator
        self.evidence_store = evidence_store
        self.episodic_memory = episodic_memory
        self.activity_log = activity_log

    def _clarification(
        self,
        *,
        case_id: str,
        user_id: str | None,
        workflow_id: str,
        question: str,
        reason: str,
        candidates: list[dict[str, Any]] | None = None,
        gate_1: dict[str, Any] | None = None,
        gate_2: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        output = {
            "workflow_id": workflow_id,
            "case_id": case_id,
            "intent": "clarification_required",
            "status": "incomplete",
            "selected_tool": None,
            "selection_reason": reason,
            "information_used": {"active_case_id": case_id},
            "action_plan": [],
            "clarification_requested": True,
            "clarification": {
                "question": question,
                "reason": reason,
                "candidates": candidates or [],
                "suggested_fields": ["phone", "candidate_id"],
            },
            "summary": question,
            "claims": [],
            "missing_information": [reason],
            "result": None,
            "source_refs": [],
            "gates": {"gate_1_sanity": gate_1, "gate_2_action": gate_2, "gate_3_closure": None},
            "execution_history": [],
            "approval_required": False,
            "cycles_used": 0,
            "max_action_cycles": self.config.max_action_cycles,
            "simulated": True,
        }
        output["gates"]["gate_3_closure"] = validate_output(
            output, case_id=case_id,
            valid_source_ids=set(self.evidence_store.bind_case(case_id)["evidence_ids"]),
        ).to_dict()
        self.activity_log.log(
            event_type="agent_instruction", case_id=case_id, user_id=user_id,
            outcome="clarification_requested", details={"workflow_id": workflow_id, "reason": reason},
        )
        return output

    def _claims_for_tool(
        self,
        tool_name: str,
        record: Any,
        case_id: str,
    ) -> tuple[list[dict[str, Any]], list[str]]:
        claims: list[dict[str, Any]] = []
        missing: list[str] = []
        result = record.result or {}
        source_ids = [ref["evidence_id"] for ref in record.source_refs]

        if tool_name == "search_case_evidence":
            if result.get("match_status") == "exact":
                claims.append({
                    "statement": f"Found {len(result.get('records', []))} case-bound evidence records matching the exact phone identifier.",
                    "supported": True,
                    "source_ids": source_ids,
                })
            else:
                missing.append(result.get("reason") or result.get("match_status", "no_exact_match"))
        elif tool_name == "find_subscriber_details":
            candidates = result.get("candidates") or []
            if result.get("lookup_match_status") == "exact" and len(candidates) == 1:
                cand = candidates[0]
                claims.append({
                    "statement": f"CAF record(s) for this identifier list subscriber '{cand['subscriber_name']}' with operator '{cand['operator']}'; identity is not established by the phone number alone.",
                    "supported": True,
                    "source_ids": cand["source_ids"],
                })
            else:
                missing.append("ambiguous_or_missing_caf_candidate")
        elif tool_name == "correlate_cdr_ipdr":
            status = result.get("correlation_status", "")
            if status.startswith("completed"):
                claims.append({
                    "statement": f"Observed {len(result.get('links', []))} shared-identifier link(s) across the case-bound CDR, IPDR and CAF records.",
                    "supported": True,
                    "source_ids": source_ids,
                })
            elif status == "no_links_found":
                claims.append({
                    "statement": "No shared-identifier links were found across the case-bound CDR, IPDR and CAF records for this phone.",
                    "supported": True,
                    "source_ids": source_ids,
                })
            else:
                missing.append("correlation_blocked_by_ambiguity")
        elif tool_name == "retrieve_case_memory":
            claims.append({
                "statement": f"Case {case_id} has {len(result.get('memory_slices', []))} deterministic episodic memory slice(s).",
                "supported": False,
                "source_ids": [],
            })
        elif tool_name == "generate_notice_draft":
            doc = result.get("document") or {}
            claims.append({
                "statement": f"Saved simulated notice draft {doc.get('document_id')} with status awaiting_io_review; it was not sent and is not legally valid.",
                "supported": False,
                "source_ids": [],
            })
            if source_ids:
                claims.append({
                    "statement": "The draft cites case-bound evidence source references.",
                    "supported": True,
                    "source_ids": source_ids,
                })
        return claims, missing

    def run(
        self,
        *,
        case_id: str,
        user: Any,
        instruction: str,
        phone: str | None = None,
        candidate_id: str | None = None,
        requested_tool: str | None = None,
    ) -> dict[str, Any]:
        case = self.case_store.get_case(case_id)
        user_id = getattr(user, "user_id", None)
        workflow_id = f"WF-{uuid.uuid4().hex[:10].upper()}"
        self.evidence_store.bind_case(case_id, case.get("case_tags", []))
        valid_source_ids = set(self.evidence_store.bind_case(case_id)["evidence_ids"])
        self.activity_log.log(
            event_type="agent_instruction", case_id=case_id, user_id=user_id,
            outcome="received", details={"workflow_id": workflow_id, "instruction_length": len(instruction)},
        )

        intent, planned_tools, selection_reason = detect_intent(instruction)
        if intent is None:
            return self._clarification(
                case_id=case_id, user_id=user_id, workflow_id=workflow_id,
                question="I could not determine the intended operation. Please specify whether to search evidence, find subscriber details, correlate CDR/IPDR, recall memory, or draft a notice.",
                reason="unrecognised_instruction",
            )
        if requested_tool:
            # Gate 2 will authorize or reject this requested tool; the agent cannot force it.
            planned_tools = [requested_tool]
            selection_reason = f"IO explicitly requested tool '{requested_tool}'; subject to Gate 2 authorization."

        extracted = extract_phones(instruction)
        explicit_phone = phone or (extracted[0] if len(extracted) == 1 else None)
        if not explicit_phone and extracted:
            return self._clarification(
                case_id=case_id, user_id=user_id, workflow_id=workflow_id,
                question=f"Multiple phone identifiers were found ({', '.join(extracted)}). Please specify which one to use.",
                reason="multiple_phone_identifiers",
            )
        if not explicit_phone:
            explicit_phone = case.get("focus_phone")
        if not explicit_phone and requested_tool != "retrieve_case_memory" and intent != "recall_memory":
            return self._clarification(
                case_id=case_id, user_id=user_id, workflow_id=workflow_id,
                question="Please provide the 10-digit phone identifier to look up (or set focus_phone on the active case).",
                reason="missing_phone_identifier",
            )

        action_plan = [
            {
                "step": index + 1,
                "tool_name": tool,
                "purpose": self.orchestrator.catalog_entry(tool)["purpose"]
                if hasattr(self.orchestrator, "catalog_entry") else tool.replace("_", " "),
                "case_id": case_id,
                "arguments": {"phone": explicit_phone, "candidate_id": candidate_id},
            }
            for index, tool in enumerate(planned_tools[: self.config.max_action_cycles])
        ]

        execution_history: list[dict[str, Any]] = []
        gate_1: dict[str, Any] | None = None
        gate_2: dict[str, Any] | None = None
        gate_3: dict[str, Any] | None = None
        claims: list[dict[str, Any]] = []
        missing_information: list[str] = []
        source_refs: list[dict[str, Any]] = []
        last_result: dict[str, Any] | None = None
        last_tool: str | None = None
        status = "incomplete"
        clarification_requested = False
        clarification: dict[str, Any] | None = None
        approval_required = False
        cycles_used = 0
        stop_reason: str | None = None

        for tool_name in planned_tools[: self.config.max_action_cycles]:
            cycles_used += 1
            args: dict[str, Any] = {"case_id": case_id}
            if tool_name != "retrieve_case_memory" and explicit_phone:
                args["phone"] = explicit_phone
            if candidate_id:
                args["candidate_id"] = candidate_id
            record = self.orchestrator.execute(
                user=user, case_id=case_id, tool_name=tool_name, arguments=args
            )
            history_entry = record.to_record()
            execution_history.append(history_entry)
            gate_1 = history_entry.get("gate_1") or gate_1
            gate_2 = history_entry.get("gate_2") or gate_2

            if history_entry["status"] in {"blocked", "failed"}:
                status = "blocked" if history_entry["status"] == "blocked" else "failed"
                stop_reason = history_entry.get("error")
                approval_required = history_entry.get("approval_required", False)
                if history_entry.get("clarification_requested") or record.result and (
                    isinstance(record.result, dict) and record.result.get("match_status") == "ambiguous"
                ):
                    clarification_requested = True
                    lookup = record.result if isinstance(record.result, dict) else {}
                    candidates = lookup.get("candidates") or (lookup.get("lookup", {}).get("candidates") if isinstance(lookup.get("lookup"), dict) else []) or []
                    clarification = {
                        "question": "Multiple candidate records or conflicting identifiers match. Please select a candidate_id and resend.",
                        "reason": history_entry.get("error") or "ambiguous_evidence",
                        "candidates": candidates,
                        "suggested_fields": ["candidate_id", "phone"],
                    }
                    status = "incomplete"
                break

            tool_claims, tool_missing = self._claims_for_tool(tool_name, record, case_id)
            claims.extend(tool_claims)
            missing_information.extend(tool_missing)
            for ref in record.source_refs:
                if ref["evidence_id"] in valid_source_ids and ref not in source_refs:
                    source_refs.append(ref)
            last_result = record.result
            last_tool = tool_name
            approval_required = approval_required or history_entry.get("approval_required", False)
            status = "completed" if history_entry["status"] in {"completed", "awaiting_io_review"} else "incomplete"

            # Stop condition: ambiguity in search before attempting draft generation.
            if tool_missing or (isinstance(record.result, dict) and record.result.get("clarification_required")):
                clarification_requested = True
                lookup = record.result if isinstance(record.result, dict) else {}
                clarification = {
                    "question": "The evidence match is ambiguous or incomplete. Please select a candidate_id or provide a precise 10-digit phone identifier.",
                    "reason": ";".join(tool_missing) or "ambiguous_evidence",
                    "candidates": lookup.get("candidates") or (lookup.get("lookup", {}).get("candidates") if isinstance(lookup.get("lookup"), dict) else []) or [],
                    "suggested_fields": ["candidate_id", "phone"],
                }
                status = "incomplete"
                stop_reason = clarification["reason"]
                break

        if status == "completed":
            summary = (
                f"Simulated workflow {workflow_id} completed '{intent}' using "
                f"{cycles_used} bounded cycle(s); tool={last_tool}."
                + (" IO approval is required." if approval_required else "")
            )
        elif clarification_requested:
            summary = clarification["question"] if clarification else "Clarification required."
        else:
            reason_text = f"; reason={stop_reason}" if stop_reason else ""
            summary = f"Simulated workflow {workflow_id} stopped ({status}){reason_text}."

        output: dict[str, Any] = {
            "workflow_id": workflow_id,
            "case_id": case_id,
            "intent": intent,
            "status": status,
            "selected_tool": last_tool or (planned_tools[0] if planned_tools else None),
            "selection_reason": selection_reason,
            "information_used": {
                "active_case_id": case_id,
                "phone": explicit_phone,
                "candidate_id": candidate_id,
                "case_focus_phone_used": phone is None and not extracted and bool(case.get("focus_phone")),
                "case_tags": case.get("case_tags", []),
            },
            "action_plan": action_plan,
            "clarification_requested": clarification_requested,
            "clarification": clarification,
            "summary": summary,
            "claims": claims,
            "missing_information": missing_information,
            "result": last_result,
            "source_refs": source_refs,
            "gates": {"gate_1_sanity": gate_1, "gate_2_action": gate_2, "gate_3_closure": None},
            "execution_history": execution_history,
            "approval_required": approval_required,
            "cycles_used": cycles_used,
            "max_action_cycles": self.config.max_action_cycles,
            "max_attempts_per_tool": self.config.max_attempts_per_tool,
            "tool_timeout_seconds": self.config.tool_timeout_seconds,
            "simulated": True,
        }
        gate_3 = validate_output(output, case_id=case_id, valid_source_ids=valid_source_ids)
        output["gates"]["gate_3_closure"] = gate_3.to_dict()
        if not gate_3.passed:
            output["status"] = "rejected"
            output["summary"] = "Gate 3 rejected the simulated output due to unsupported claims or invalid source references."
            output["claims"] = []
        elif status in {"completed", "incomplete"} and cycles_used > 0:
            slice_data = self.episodic_memory.update_after_workflow(
                case_id=case_id,
                workflow_id=workflow_id,
                intent=intent,
                tool_name=last_tool,
                status=output["status"],
                source_ids=[ref["evidence_id"] for ref in source_refs],
                approval_required=approval_required,
            )
            output["memory_update"] = slice_data
            self.activity_log.log(
                event_type="memory_update", case_id=case_id, user_id=user_id,
                outcome="saved", details={"memory_id": slice_data["memory_id"], "source_count": len(slice_data["source_ids"])},
            )
        self.activity_log.log(
            event_type="agent_workflow_result", case_id=case_id, user_id=user_id,
            outcome=output["status"], details={"workflow_id": workflow_id, "cycles": cycles_used},
        )
        return output
