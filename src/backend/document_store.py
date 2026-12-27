"""Simulated notice-draft storage with version tracking and IO review states.

Drafts are populated from a predefined sample template. Nothing is ever sent,
and a populated template is never represented as legally valid.
"""

from __future__ import annotations

import uuid
from typing import Any

from .case_store import utc_now, validate_case_id
from .config import BackendConfig
from .json_store import read_json, write_json

REVIEW_STATUSES = {"awaiting_io_review", "approved", "rejected"}

NOTICE_TEMPLATE = """DRAFT NOTICE — SIMULATED TEMPLATE (NOT LEGALLY VALID, NOT SENT)

Case reference: {case_id}
FIR reference: {fir_number}
Prepared for IO review by: {created_by}
Recipient candidate (from CAF record {caf_evidence_id}):
  Subscriber name: {subscriber_name}
  Operator: {operator}
  Address: {address}

Subject: Request for records associated with identifier {phone}

This is a locally generated sample draft based on the case-bound evidence
references listed below. It has NOT been sent to any operator or person, and
its legal validity has NOT been reviewed or established.

Source evidence references:
{source_refs}
"""


class DocumentError(Exception):
    pass


class DocumentNotFound(DocumentError):
    pass


class AmbiguousRecipient(DocumentError):
    pass


class DocumentStore:
    def __init__(self, config: BackendConfig) -> None:
        self.config = config
        self._data = self._load()

    def _load(self) -> dict[str, Any]:
        data = read_json(self.config.documents_file, default={})
        if isinstance(data, dict) and "documents" in data:
            return data
        return {"schema_version": "1.0", "documents": []}

    def _save(self) -> None:
        write_json(self.config.documents_file, self._data)

    def _all(self) -> list[dict[str, Any]]:
        return self._data["documents"]

    def list_for_case(self, case_id: str) -> list[dict[str, Any]]:
        validate_case_id(case_id)
        return [dict(d) for d in self._all() if d["case_id"] == case_id]

    def get(self, document_id: str) -> dict[str, Any]:
        for document in self._all():
            if document["document_id"] == document_id:
                return dict(document)
        raise DocumentNotFound(f"Document '{document_id}' does not exist")

    def create_draft(
        self,
        *,
        case_id: str,
        phone: str,
        lookup: dict[str, Any],
        created_by: str,
        fir_number: str | None = None,
    ) -> dict[str, Any]:
        validate_case_id(case_id)
        if lookup["match_status"] != "exact":
            raise AmbiguousRecipient(
                "Recipient cannot be resolved from evidence; ask the IO to clarify."
            )
        candidates = lookup.get("candidates") or []
        if len(candidates) != 1:
            raise AmbiguousRecipient(
                "Multiple or missing CAF candidates for this number; IO clarification required."
            )
        candidate = candidates[0]
        source_ids = [ref["evidence_id"] for ref in lookup.get("source_refs", [])]
        body = NOTICE_TEMPLATE.format(
            case_id=case_id,
            fir_number=fir_number or "not recorded",
            created_by=created_by,
            caf_evidence_id=", ".join(candidate["source_ids"]),
            subscriber_name=candidate["subscriber_name"],
            operator=candidate["operator"],
            address=candidate["address"] or "not available",
            phone=phone,
            source_refs="\n".join(f"  - {ref}" for ref in source_ids) or "  - none",
        )
        now = utc_now()
        document = {
            "document_id": f"DOC-{uuid.uuid4().hex[:10].upper()}",
            "case_id": case_id,
            "document_type": "notice_draft",
            "title": f"Sample notice draft for {phone}",
            "phone": phone,
            "recipient_candidate": {
                "candidate_id": candidate["candidate_id"],
                "subscriber_name": candidate["subscriber_name"],
                "operator": candidate["operator"],
                "address": candidate["address"],
                "source_ids": candidate["source_ids"],
            },
            "body": body,
            "source_ids": source_ids,
            "source_refs": lookup.get("source_refs", []),
            "status": "awaiting_io_review",
            "approval_required": True,
            "legally_valid": False,
            "sent": False,
            "simulated": True,
            "created_by": created_by,
            "created_at": now,
            "updated_at": now,
            "version": 1,
            "versions": [
                {"version": 1, "body": body, "status": "awaiting_io_review", "edited_by": created_by, "edited_at": now}
            ],
            "review": None,
        }
        self._all().append(document)
        self._save()
        return dict(document)

    def edit_draft(
        self,
        document_id: str,
        *,
        new_body: str,
        edited_by: str,
    ) -> dict[str, Any]:
        document = self.get(document_id)
        if document["status"] != "awaiting_io_review":
            raise DocumentError("Only drafts awaiting IO review can be edited")
        if not isinstance(new_body, str) or not new_body.strip():
            raise DocumentError("new_body must be non-empty")
        document["body"] = new_body.strip()
        document["version"] = int(document["version"]) + 1
        document["updated_at"] = utc_now()
        document["versions"].append(
            {
                "version": document["version"],
                "body": document["body"],
                "status": document["status"],
                "edited_by": edited_by,
                "edited_at": document["updated_at"],
            }
        )
        self._replace(document)
        return dict(document)

    def review_draft(
        self,
        document_id: str,
        *,
        decision: str,
        reviewer_id: str,
        notes: str | None = None,
    ) -> dict[str, Any]:
        if decision not in {"approve", "reject"}:
            raise DocumentError("decision must be 'approve' or 'reject'")
        document = self.get(document_id)
        if document["status"] != "awaiting_io_review":
            raise DocumentError("This document has already been reviewed")
        if reviewer_id == document["created_by"]:
            raise DocumentError("Reviewer must be a different IO than the draft author")
        now = utc_now()
        document["status"] = "approved" if decision == "approve" else "rejected"
        document["review"] = {
            "decision": document["status"],
            "reviewer_id": reviewer_id,
            "notes": notes,
            "reviewed_at": now,
            "notice_sent": False,
            "legally_valid": False,
        }
        document["updated_at"] = now
        self._replace(document)
        return dict(document)

    def _replace(self, updated: dict[str, Any]) -> None:
        self._data["documents"] = [
            updated if d["document_id"] == updated["document_id"] else d
            for d in self._all()
        ]
        self._save()
