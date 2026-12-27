"""Append-only local audit/activity log with case scoping.

Stores event metadata only; never logs passwords, tokens or raw dataset dumps.
"""

from __future__ import annotations

import re
import uuid
from typing import Any

from .case_store import utc_now, validate_case_id
from .config import BackendConfig
from .json_store import read_json, write_json

SENSITIVE_KEY = re.compile(r"password|token|secret|authorization", re.IGNORECASE)


def _sanitize(details: dict[str, Any] | None) -> dict[str, Any]:
    if not details:
        return {}
    clean: dict[str, Any] = {}
    for key, value in details.items():
        if SENSITIVE_KEY.search(str(key)):
            continue
        text = str(value)
        clean[str(key)] = text[:300]
    return clean


class ActivityLog:
    def __init__(self, config: BackendConfig) -> None:
        self.config = config
        self._data = self._load()

    def _load(self) -> dict[str, Any]:
        data = read_json(self.config.activity_file, default={})
        if isinstance(data, dict) and "events" in data:
            return data
        return {"schema_version": "1.0", "events": []}

    def _save(self) -> None:
        write_json(self.config.activity_file, self._data)

    def log(
        self,
        *,
        event_type: str,
        outcome: str,
        user_id: str | None = None,
        case_id: str | None = None,
        details: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        if case_id is not None:
            validate_case_id(case_id)
        event = {
            "event_id": f"EVT-{uuid.uuid4().hex[:10].upper()}",
            "case_id": case_id,
            "user_id": user_id,
            "event_type": event_type,
            "timestamp": utc_now(),
            "outcome": outcome,
            "details": _sanitize(details),
        }
        self._data["events"].append(event)
        self._save()
        return event

    def for_case(self, case_id: str, limit: int = 100) -> list[dict[str, Any]]:
        validate_case_id(case_id)
        events = [e for e in self._data["events"] if e["case_id"] == case_id]
        return events[-max(1, limit):]
