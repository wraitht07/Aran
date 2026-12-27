"""Case management with local JSON persistence and strict case separation."""

from __future__ import annotations

import re
import uuid
from datetime import datetime, timezone
from typing import Any

from .config import BackendConfig
from .json_store import read_json, write_json

CASE_ID_PATTERN = re.compile(r"^[A-Za-z0-9_-]{3,64}$")
FOLDER_REF_PATTERN = re.compile(r"^[A-Za-z0-9_.:-]{1,120}$")
PHONE_PATTERN = re.compile(r"^[0-9X]{10}$")


class CaseError(Exception):
    """Base error for case operations."""


class CaseNotFound(CaseError):
    pass


class InvalidCaseInput(CaseError):
    pass


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def validate_case_id(case_id: str) -> str:
    if not isinstance(case_id, str) or not CASE_ID_PATTERN.fullmatch(case_id):
        raise InvalidCaseInput("case_id must be 3-64 alphanumeric, '_' or '-' characters")
    return case_id


def validate_folder_ref(folder_ref: str | None) -> str | None:
    """Validate an opaque logical case-folder label (never a filesystem path)."""
    if folder_ref is None:
        return None
    if not FOLDER_REF_PATTERN.fullmatch(folder_ref) or ".." in folder_ref:
        raise InvalidCaseInput(
            "folder_ref must be an opaque logical label (no path separators or '..')"
        )
    return folder_ref


def validate_focus_phone(phone: str | None) -> str | None:
    if phone is None:
        return None
    if not PHONE_PATTERN.fullmatch(phone):
        raise InvalidCaseInput("focus_phone must be a 10-digit identifier")
    return phone


class CaseStore:
    def __init__(self, config: BackendConfig, seed_demo: bool = True) -> None:
        self.config = config
        self._seed_demo = seed_demo
        self._ensure_file()

    def _ensure_file(self) -> None:
        if not self.config.cases_file.is_file() and self._seed_demo:
            self._save(self._default_payload())

    def _load(self) -> dict[str, Any]:
        data = read_json(self.config.cases_file, default=None)
        if data is None and self._seed_demo:
            data = self._default_payload()
            write_json(self.config.cases_file, data)
        if not isinstance(data, dict) or "cases" not in data:
            raise CaseError("cases.json has an invalid structure")
        return data

    def _save(self, data: dict[str, Any]) -> None:
        write_json(self.config.cases_file, data)

    def _default_payload(self) -> dict[str, Any]:
        """Seed one illustrative case; no evidence content or identity claims."""
        case_id = "CASE-FIR-104-2026"
        now = utc_now()
        return {
            "active_case_id": case_id,
            "cases": {
                case_id: {
                    "case_id": case_id,
                    "title": "Sample cybercrime investigation (FIR_104_2026)",
                    "fir_number": "FIR_104_2026",
                    "description": "Local demonstration case bound to the supplied mock CDR/IPDR/CAF samples.",
                    "status": "open",
                    "assigned_io": "USR-IO-01",
                    "created_by": "USR-ADMIN-01",
                    "folder_ref": "CASE_FOLDER_FIR_104_2026",
                    "focus_phone": None,
                    "case_tags": ["FIR_104_2026"],
                    "created_at": now,
                    "updated_at": now,
                    "reopen_count": 0,
                    "reopen_history": [],
                }
            },
        }

    def list_cases(self) -> list[dict[str, Any]]:
        data = self._load()
        active = data.get("active_case_id")
        cases = []
        for case in data["cases"].values():
            item = dict(case)
            item["is_active"] = item["case_id"] == active
            cases.append(item)
        return sorted(cases, key=lambda c: c["created_at"])

    def get_case(self, case_id: str) -> dict[str, Any]:
        validate_case_id(case_id)
        data = self._load()
        case = data["cases"].get(case_id)
        if case is None:
            raise CaseNotFound(f"Case '{case_id}' does not exist")
        result = dict(case)
        result["is_active"] = data.get("active_case_id") == case_id
        return result

    def get_active_case(self) -> dict[str, Any] | None:
        data = self._load()
        active = data.get("active_case_id")
        if not active:
            return None
        case = data["cases"].get(active)
        return dict(case) if case else None

    def create_case(
        self,
        *,
        title: str,
        assigned_io: str,
        fir_number: str | None = None,
        description: str | None = None,
        folder_ref: str | None = None,
        focus_phone: str | None = None,
        case_tags: list[str] | None = None,
        created_by: str = "system",
    ) -> dict[str, Any]:
        if not isinstance(title, str) or not title.strip():
            raise InvalidCaseInput("title is required")
        if not isinstance(assigned_io, str) or not assigned_io.strip():
            raise InvalidCaseInput("assigned_io is required")
        validate_folder_ref(folder_ref)
        validate_focus_phone(focus_phone)
        now = utc_now()
        case_id = f"CASE-{uuid.uuid4().hex[:10].upper()}"
        case = {
            "case_id": case_id,
            "title": title.strip(),
            "fir_number": (fir_number or "").strip() or None,
            "description": (description or "").strip() or None,
            "status": "open",
            "assigned_io": assigned_io.strip(),
            "created_by": created_by,
            "folder_ref": validate_folder_ref(folder_ref),
            "focus_phone": validate_focus_phone(focus_phone),
            "case_tags": list(case_tags or []),
            "created_at": now,
            "updated_at": now,
            "reopen_count": 0,
            "reopen_history": [],
        }
        data = self._load()
        data["cases"][case_id] = case
        if not data.get("active_case_id"):
            data["active_case_id"] = case_id
        self._save(data)
        return self.get_case(case_id)

    def update_metadata(
        self,
        case_id: str,
        *,
        title: str | None = None,
        fir_number: str | None = None,
        description: str | None = None,
        assigned_io: str | None = None,
        folder_ref: str | None = None,
        focus_phone: str | None = None,
        status: str | None = None,
        case_tags: list[str] | None = None,
    ) -> dict[str, Any]:
        data = self._load()
        case = data["cases"].get(validate_case_id(case_id))
        if case is None:
            raise CaseNotFound(f"Case '{case_id}' does not exist")
        allowed_status = {"open", "reopened", "closed", "archived"}
        if status is not None and status not in allowed_status:
            raise InvalidCaseInput(f"status must be one of {sorted(allowed_status)}")
        if folder_ref is not None:
            validate_folder_ref(folder_ref)
        if focus_phone is not None:
            validate_focus_phone(focus_phone)
        if title is not None:
            if not title.strip():
                raise InvalidCaseInput("title cannot be blank")
            case["title"] = title.strip()
        for field, value in (
            ("fir_number", fir_number),
            ("description", description),
            ("assigned_io", assigned_io),
            ("folder_ref", folder_ref),
            ("focus_phone", focus_phone),
            ("status", status),
            ("case_tags", case_tags),
        ):
            if value is not None:
                case[field] = value
        case["updated_at"] = utc_now()
        self._save(data)
        return self.get_case(case_id)

    def select_active_case(self, case_id: str) -> dict[str, Any]:
        case = self.get_case(case_id)
        data = self._load()
        data["active_case_id"] = case["case_id"]
        self._save(data)
        return self.get_case(case_id)

    def reopen_case(self, case_id: str, *, user_id: str, reason: str = "") -> dict[str, Any]:
        case = self.get_case(case_id)
        now = utc_now()
        history_entry = {
            "reopened_at": now,
            "reopened_by": user_id,
            "reason": reason.strip() or None,
            "previous_status": case["status"],
            "reopen_count": int(case.get("reopen_count", 0)) + 1,
        }
        data = self._load()
        target = data["cases"][case["case_id"]]
        target["status"] = "reopened"
        target["updated_at"] = now
        target["reopen_count"] = history_entry["reopen_count"]
        target.setdefault("reopen_history", []).append(history_entry)
        data["active_case_id"] = case["case_id"]
        self._save(data)
        return self.get_case(case["case_id"])
