"""Case-scoped episodic memory stored in data/memory/agent_memory.json.

Demonstration feature only: deterministic summaries and evidence references,
never raw CDR/IPDR/CAF rows and never LLM-powered summarisation.
"""

from __future__ import annotations

import uuid
from typing import Any

from ..case_store import utc_now, validate_case_id
from ..config import BackendConfig
from ..json_store import read_json, write_json

MAX_CONTENT_LENGTH = 1000
VALID_MEMORY_TYPES = {"workflow_summary", "case_note", "evidence_reference", "review_status"}


class MemoryIsolationError(Exception):
    """Raised when cross-case memory access is attempted without authorization."""


class EpisodicMemory:
    def __init__(self, config: BackendConfig) -> None:
        self.config = config
        self._data = self._load()

    def _load(self) -> dict[str, Any]:
        data = read_json(self.config.agent_memory_file, default={})
        if isinstance(data, dict) and "slices" in data:
            return data
        return {"schema_version": "1.0", "slices": []}

    def _save(self) -> None:
        write_json(self.config.agent_memory_file, self._data)

    def add_slice(
        self,
        *,
        case_id: str,
        content: str,
        source_ids: list[str] | None = None,
        memory_type: str = "case_note",
        workflow_id: str | None = None,
    ) -> dict[str, Any]:
        validate_case_id(case_id)
        if memory_type not in VALID_MEMORY_TYPES:
            raise ValueError(f"memory_type must be one of {sorted(VALID_MEMORY_TYPES)}")
        if not isinstance(content, str) or not content.strip():
            raise ValueError("content must be a non-empty string")
        if len(content) > MAX_CONTENT_LENGTH:
            raise ValueError(f"content exceeds {MAX_CONTENT_LENGTH} characters; store summaries only")
        slice_data = {
            "memory_id": f"MEM-{uuid.uuid4().hex[:10].upper()}",
            "case_id": case_id,
            "content": content.strip(),
            "source_ids": list(dict.fromkeys(source_ids or [])),
            "created_at": utc_now(),
            "memory_type": memory_type,
            "deterministic_summary": True,
            "workflow_id": workflow_id,
        }
        self._data["slices"].append(slice_data)
        self._save()
        return slice_data

    def get_case_memory(self, case_id: str, limit: int | None = None) -> list[dict[str, Any]]:
        """Return memory slices strictly for the requested case."""
        validate_case_id(case_id)
        slices = [s for s in self._data["slices"] if s["case_id"] == case_id]
        return slices[-max(1, limit):] if limit else slices

    def get_recent_relevant(
        self,
        case_id: str,
        *,
        keywords: list[str] | None = None,
        limit: int = 5,
    ) -> list[dict[str, Any]]:
        """Deterministic keyword-filtered recent memory for one case only."""
        slices = self.get_case_memory(case_id)
        if keywords:
            terms = [k.lower() for k in keywords if k]
            slices = [
                s for s in slices
                if any(term in s["content"].lower() for term in terms)
            ]
        return slices[-max(1, limit):]

    def case_summary(self, case_id: str) -> str:
        slices = self.get_case_memory(case_id)
        if not slices:
            return f"No episodic memory recorded for case {case_id}."
        last = slices[-1]
        return (
            f"Case {case_id} has {len(slices)} memory slice(s). "
            f"Most recent ({last['memory_type']}): {last['content']}"
        )

    def update_after_workflow(
        self,
        *,
        case_id: str,
        workflow_id: str,
        intent: str,
        tool_name: str | None,
        status: str,
        source_ids: list[str],
        approval_required: bool = False,
    ) -> dict[str, Any]:
        parts = [f"Deterministic workflow {workflow_id} ({intent})"]
        parts.append(f"tool={tool_name or 'none'}")
        parts.append(f"status={status}")
        if approval_required:
            parts.append("IO review required")
        if source_ids:
            parts.append(f"evidence_refs={','.join(sorted(set(source_ids)))}")
        else:
            parts.append("no_case_bound_evidence_refs")
        return self.add_slice(
            case_id=case_id,
            content="; ".join(parts),
            source_ids=source_ids,
            memory_type="workflow_summary",
            workflow_id=workflow_id,
        )

    def ensure_cross_case_isolation(self) -> None:
        """Sanity check that no slice has an invalid or cross-contaminated case_id."""
        for slice_data in self._data["slices"]:
            try:
                validate_case_id(slice_data["case_id"])
            except Exception as exc:
                raise MemoryIsolationError("Invalid case_id in memory store") from exc
