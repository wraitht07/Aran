"""Short-term, case-scoped evidence context (references and summaries only).

This is distinct from agent/episodic_memory.py: evidence_memory tracks which
evidence IDs a case has looked up or correlated, without copying CSV rows.
"""

from __future__ import annotations

from typing import Any

from .case_store import utc_now, validate_case_id
from .config import BackendConfig
from .json_store import read_json, write_json


class EvidenceMemory:
    def __init__(self, config: BackendConfig) -> None:
        self.config = config
        self._data = self._load()

    def _load(self) -> dict[str, Any]:
        data = read_json(self.config.evidence_memory_file, default={})
        return data if isinstance(data, dict) else {}

    def _save(self) -> None:
        write_json(self.config.evidence_memory_file, self._data)

    def _slice_for_case(self, case_id: str) -> dict[str, Any]:
        validate_case_id(case_id)
        return self._data.setdefault(
            case_id, {"case_id": case_id, "updated_at": utc_now(), "entries": []}
        )

    def record_lookup(
        self,
        case_id: str,
        *,
        query: dict[str, Any],
        source_ids: list[str],
        match_status: str,
        action: str = "evidence_lookup",
    ) -> dict[str, Any]:
        """Store only source references and a short deterministic summary."""
        bucket = self._slice_for_case(case_id)
        entry = {
            "entry_id": f"EVM-{len(bucket['entries']) + 1:04d}",
            "case_id": case_id,
            "action": action,
            "query": query,
            "match_status": match_status,
            "source_ids": list(dict.fromkeys(source_ids)),
            "summary": f"{action} for {query} returned {match_status} with {len(source_ids)} source reference(s).",
            "created_at": utc_now(),
        }
        bucket["entries"].append(entry)
        bucket["updated_at"] = entry["created_at"]
        self._save()
        return entry

    def get_case_context(self, case_id: str, limit: int = 20) -> dict[str, Any]:
        validate_case_id(case_id)
        bucket = self._data.get(case_id, {"case_id": case_id, "updated_at": None, "entries": []})
        return {
            "case_id": case_id,
            "updated_at": bucket["updated_at"],
            "entry_count": len(bucket["entries"]),
            "recent_entries": bucket["entries"][-max(1, limit):],
            "note": "Reference-only evidence context; original CSV rows are not duplicated.",
        }

    def source_ids_for_case(self, case_id: str) -> list[str]:
        validate_case_id(case_id)
        bucket = self._data.get(case_id, {})
        return list(dict.fromkeys(
            sid for entry in bucket.get("entries", []) for sid in entry.get("source_ids", [])
        ))
