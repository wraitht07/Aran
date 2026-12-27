"""Evidence store: loading, integrity hashing, case binding and record linking.

Original CSV files are never modified. Every lookup is scoped to a case_id via
a persisted evidence binding created when the case first uses the store.
Shared identifiers actually present in the mock data:
  - phone identifiers: CDR.Caller_Number, CDR.Called_Number,
    IPDR.MSISDN, CAF.Mobile_Number
  - device identifier: CDR.IMEI <-> IPDR.IMEI
  - timestamps: CDR.Call_Date + Call_Time, IPDR.Session_Start_IST/End_IST,
    CAF.Activation_Date
  - CDR.Case_Tag (CDR only; IPDR and CAF have no case tag column)
"""

from __future__ import annotations

import re
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any

from .case_store import CaseError, CaseNotFound, validate_case_id
from .config import BackendConfig
from .json_store import read_json, write_json
from .sanity_gate import (
    PHONE_EXACT,
    PHONE_MASKED,
    SCHEMAS,
    ValidatedRow,
    sha256_file,
    validate_evidence_file,
)

SOURCE_FILES = {"CDR": "cdr_file", "IPDR": "ipdr_file", "CAF": "caf_file"}
IDENTITY_DISCLAIMER = (
    "A matching phone number or shared identifier does not independently prove "
    "a person's identity; conclusions require human IO assessment."
)


class EvidenceError(Exception):
    """Base error for evidence operations."""


class UnboundCase(EvidenceError):
    pass


def _phone_fields(source_type: str) -> list[str]:
    return list(SCHEMAS[source_type]["phone_fields"])


def _parse_ts(value: str | None, fmt: str) -> datetime | None:
    if not value:
        return None
    try:
        return datetime.strptime(value, fmt)
    except ValueError:
        return None


def _row_timestamp(row: ValidatedRow) -> datetime | None:
    if row.source_type == "CDR":
        return _parse_ts(row.timestamps.get("call_timestamp"), "%Y-%m-%d %H:%M:%S")
    if row.source_type == "IPDR":
        return _parse_ts(row.timestamps.get("session_start_ist"), "%Y-%m-%d %H:%M:%S")
    if row.source_type == "CAF":
        return _parse_ts(row.timestamps.get("activation_date"), "%Y-%m-%d")
    return None


class EvidenceStore:
    def __init__(self, config: BackendConfig) -> None:
        self.config = config
        self._validations = {
            source_type: validate_evidence_file(source_type, getattr(config, attr))
            for source_type, attr in SOURCE_FILES.items()
        }
        self._bindings = self._load_bindings()
        self._integrity = self._load_integrity()

    def _load_bindings(self) -> dict[str, Any]:
        data = read_json(self.config.evidence_bindings_file, default={})
        return data if isinstance(data, dict) else {}

    def _load_integrity(self) -> dict[str, Any]:
        data = read_json(self.config.evidence_integrity_file, default={})
        return data if isinstance(data, dict) else {}

    def validation_summary(self) -> dict[str, Any]:
        return {
            source_type: result.to_dict(include_rows=False)
            for source_type, result in self._validations.items()
        }

    def integrity_for_case(self, case_id: str) -> dict[str, Any]:
        validate_case_id(case_id)
        binding = self.bind_case(case_id)
        records = {}
        for source_type, attr in SOURCE_FILES.items():
            path = getattr(self.config, attr)
            try:
                digest, size = sha256_file(path)
            except OSError:
                digest, size = None, None
            try:
                relative = str(path.relative_to(self.config.project_root))
            except ValueError:
                relative = path.name
            records[source_type] = {
                "original_filename": path.name,
                "relative_path": relative,
                "sha256": digest,
                "file_size": size,
                "imported_at": binding["bound_at"],
                "case_id": case_id,
                "source_modified_since_binding": digest != binding["hashes"].get(source_type),
            }
        self._integrity[case_id] = records
        write_json(self.config.evidence_integrity_file, self._integrity)
        return records

    def _tags_for_case(self, case_id: str) -> list[str]:
        try:
            from .case_store import CaseStore

            case = CaseStore(self.config, seed_demo=False).get_case(case_id)
        except CaseError:
            return []
        tags = [str(t) for t in case.get("case_tags", [])]
        if case.get("fir_number"):
            tags.append(str(case["fir_number"]))
        return list(dict.fromkeys(tags))

    def bind_case(self, case_id: str, case_tags: list[str] | None = None) -> dict[str, Any]:
        """Create/reuse a case-scoped binding of valid evidence IDs."""
        validate_case_id(case_id)
        existing = self._bindings.get(case_id)
        if existing is not None and not case_tags:
            return existing
        if not case_tags:
            case_tags = self._tags_for_case(case_id)

        hashes: dict[str, str] = {}
        bound_ids: list[str] = []
        for source_type, attr in SOURCE_FILES.items():
            path = getattr(self.config, attr)
            try:
                hashes[source_type], _ = sha256_file(path)
            except OSError:
                hashes[source_type] = ""
        for source_type in ("CDR", "IPDR", "CAF"):
            for row in self._validations[source_type].rows:
                if not row.valid:
                    continue
                # CDR rows tagged for another FIR are not bound to this case.
                if source_type == "CDR" and case_tags:
                    tag = row.fields.get("Case_Tag")
                    if tag and not any(t in tag for t in case_tags):
                        continue
                bound_ids.append(row.evidence_id)
        binding = {
            "case_id": case_id,
            "bound_at": (existing or {}).get("bound_at") or datetime.utcnow().isoformat(timespec="seconds") + "Z",
            "case_tags": case_tags or [],
            "hashes": hashes,
            "evidence_ids": bound_ids,
            "note": (
                "IPDR and CAF mock CSVs have no Case_Tag column; valid rows are "
                "bound to each case as shared sample sources without identity conclusions."
            ),
        }
        self._bindings[case_id] = binding
        write_json(self.config.evidence_bindings_file, self._bindings)
        return binding

    def _bound_rows(self, case_id: str) -> list[ValidatedRow]:
        binding = self.bind_case(case_id)
        allowed = set(binding["evidence_ids"])
        rows = []
        for source_type in ("CDR", "IPDR", "CAF"):
            rows.extend(r for r in self._validations[source_type].rows if r.evidence_id in allowed)
        return rows

    def _row_public(self, row: ValidatedRow) -> dict[str, Any]:
        return {
            "evidence_id": row.evidence_id,
            "source_type": row.source_type,
            "source_file": row.source_file,
            "source_line": row.source_line,
            "fields": row.fields,
            "timestamps": row.timestamps,
            "validation_status": "valid" if row.valid else "invalid",
            "warnings": row.warnings,
            "issues": row.issues,
        }

    @staticmethod
    def _source_ref(row: ValidatedRow) -> dict[str, Any]:
        return {
            "evidence_id": row.evidence_id,
            "source_type": row.source_type,
            "source_file": row.source_file,
            "source_line": row.source_line,
        }

    def list_evidence(self, case_id: str, source_type: str | None = None) -> dict[str, Any]:
        validate_case_id(case_id)
        rows = self._bound_rows(case_id)
        binding = self.bind_case(case_id)
        excluded = [
            self._row_public(row)
            for st in ("CDR", "IPDR", "CAF")
            for row in self._validations[st].rows
            if not row.valid
        ]
        selected = [
            self._row_public(r)
            for r in rows
            if source_type is None or r.source_type == source_type.upper()
        ]
        return {
            "case_id": case_id,
            "binding": {
                "bound_at": binding["bound_at"],
                "case_tags": binding["case_tags"],
                "bound_record_count": len(binding["evidence_ids"]),
            },
            "gate_1": self._gate1_summary(),
            "records": selected,
            "excluded_invalid_records": excluded,
            "source_refs": [self._source_ref(r) for r in rows if source_type is None or r.source_type == source_type.upper()],
            "identity_disclaimer": IDENTITY_DISCLAIMER,
        }

    def _gate1_summary(self) -> dict[str, Any]:
        return {
            "gate": "gate_1_sanity",
            "status": "passed_with_warnings",
            "sources": {
                st: {
                    "status": result.status,
                    "file": result.source_file,
                    "records_total": result.records_total,
                    "valid_records": result.valid_records,
                    "invalid_record_count": len(result.invalid_records),
                    "warning_count": len(result.warnings),
                    "missing_columns": result.missing_columns,
                }
                for st, result in self._validations.items()
            },
        }

    def _exact_phone_rows(self, case_id: str, phone: str) -> list[tuple[ValidatedRow, str]]:
        matches: list[tuple[ValidatedRow, str]] = []
        for row in self._bound_rows(case_id):
            for field in _phone_fields(row.source_type):
                if row.fields.get(field) == phone:
                    role = "called" if field == "Called_Number" else "identifier"
                    matches.append((row, role))
        return matches

    def lookup(
        self,
        case_id: str,
        phone: str | None = None,
        *,
        evidence_id: str | None = None,
        source_type: str | None = None,
        candidate_id: str | None = None,
    ) -> dict[str, Any]:
        """Evidence lookup distinguishing exact, ambiguous and unavailable matches."""
        validate_case_id(case_id)
        bound = self._bound_rows(case_id)
        bound_by_id = {r.evidence_id: r for r in bound}
        if evidence_id is not None:
            row = bound_by_id.get(evidence_id)
            if row is None:
                return {
                    "case_id": case_id,
                    "query": {"evidence_id": evidence_id},
                    "match_status": "unavailable",
                    "records": [],
                    "candidates": [],
                    "source_refs": [],
                    "warnings": ["evidence_id_not_bound_to_case"],
                    "gate_1": self._gate1_summary(),
                    "identity_disclaimer": IDENTITY_DISCLAIMER,
                }
            return {
                "case_id": case_id,
                "query": {"evidence_id": evidence_id},
                "match_status": "exact" if row.valid else "unavailable",
                "records": [self._row_public(row)],
                "candidates": [],
                "source_refs": [self._source_ref(row)],
                "warnings": row.warnings,
                "gate_1": self._gate1_summary(),
                "identity_disclaimer": IDENTITY_DISCLAIMER,
            }

        if phone is None or not isinstance(phone, str):
            return {
                "case_id": case_id,
                "query": {"phone": phone},
                "match_status": "invalid_query",
                "records": [],
                "candidates": [],
                "source_refs": [],
                "warnings": ["phone_query_required"],
                "gate_1": self._gate1_summary(),
                "identity_disclaimer": IDENTITY_DISCLAIMER,
            }
        phone = phone.strip()
        if PHONE_MASKED.fullmatch(phone):
            hints = [
                self._source_ref(r)
                for r in bound
                if any(r.fields.get(f) == phone for f in ("Caller_Number", "MSISDN", "Mobile_Number"))
            ]
            return {
                "case_id": case_id,
                "query": {"phone": phone},
                "match_status": "ambiguous",
                "reason": "masked_identifier_cannot_be_exact_matched",
                "records": [],
                "candidates": [],
                "source_refs": [],
                "non_exact_hints": hints,
                "warnings": ["Do not treat masked numbers as an exact identifier match."],
                "gate_1": self._gate1_summary(),
                "identity_disclaimer": IDENTITY_DISCLAIMER,
            }
        if not PHONE_EXACT.fullmatch(phone):
            return {
                "case_id": case_id,
                "query": {"phone": phone},
                "match_status": "invalid_query",
                "records": [],
                "candidates": [],
                "source_refs": [],
                "warnings": ["phone_must_be_10_digits"],
                "gate_1": self._gate1_summary(),
                "identity_disclaimer": IDENTITY_DISCLAIMER,
            }

        matches = self._exact_phone_rows(case_id, phone)
        if source_type:
            matches = [(r, role) for r, role in matches if r.source_type == source_type.upper()]

        if not matches:
            near = [
                {"evidence_id": r.evidence_id, "source_file": r.source_file,
                 "identifier": r.fields.get("Mobile_Number") or r.fields.get("Caller_Number")}
                for r in bound
                if any(PHONE_MASKED.fullmatch(str(r.fields.get(f) or "")) for f in _phone_fields(r.source_type))
            ]
            return {
                "case_id": case_id,
                "query": {"phone": phone},
                "match_status": "no_match",
                "records": [],
                "candidates": [],
                "source_refs": [],
                "non_exact_hints": near,
                "warnings": ["No exact bound evidence record matches this phone number."],
                "gate_1": self._gate1_summary(),
                "identity_disclaimer": IDENTITY_DISCLAIMER,
            }

        caf_rows = [r for r, _ in matches if r.source_type == "CAF"]
        candidate_groups: dict[tuple[str, str, str], dict[str, Any]] = {}
        for row in caf_rows:
            key = (
                row.fields.get("Subscriber_Name") or "",
                row.fields.get("Operator") or "",
                row.fields.get("Status") or "",
            )
            group = candidate_groups.setdefault(
                key,
                {
                    "candidate_id": f"CAF-CAND-{len(candidate_groups) + 1}",
                    "subscriber_name": key[0],
                    "operator": key[1],
                    "status": key[2],
                    "address": row.fields.get("Address"),
                    "source_ids": [],
                    "source_refs": [],
                },
            )
            group["source_ids"].append(row.evidence_id)
            group["source_refs"].append(self._source_ref(row))

        warnings: list[str] = []
        ambiguous_reasons: list[str] = []
        if len(candidate_groups) > 1:
            ambiguous_reasons.append("multiple_conflicting_caf_candidates")
            warnings.append("Multiple conflicting CAF subscriber records exist for this number; IO must select a candidate.")
        isp_values = {
            r.fields.get("ISP_Name")
            for r, _ in matches
            if r.source_type == "IPDR" and r.fields.get("ISP_Name")
        }
        if len(isp_values) > 1 or any("CONFLICT" in (v or "") for v in isp_values):
            ambiguous_reasons.append("conflicting_ipdr_isp_records")
            warnings.append("IPDR records report conflicting ISP values for this number.")

        candidates = list(candidate_groups.values())
        if candidate_id:
            selected = [c for c in candidates if c["candidate_id"] == candidate_id]
            if not selected:
                return {
                    "case_id": case_id,
                    "query": {"phone": phone, "candidate_id": candidate_id},
                    "match_status": "ambiguous",
                    "reason": "unknown_candidate_id",
                    "records": [],
                    "candidates": candidates,
                    "source_refs": [],
                    "warnings": ["Select one of the listed candidate_id values."],
                    "gate_1": self._gate1_summary(),
                    "identity_disclaimer": IDENTITY_DISCLAIMER,
                }
            candidates = selected

        records = [self._row_public(r) for r, _ in matches]
        source_refs = [self._source_ref(r) for r, _ in matches]
        if not candidate_groups:
            warnings.append("no_caf_candidate_found_for_phone")
        match_status = "ambiguous" if ambiguous_reasons else "exact"
        if candidate_groups and len(candidate_groups) == 1 and not ambiguous_reasons:
            match_status = "exact"
        return {
            "case_id": case_id,
            "query": {"phone": phone, "candidate_id": candidate_id},
            "match_status": match_status,
            "ambiguous_reasons": ambiguous_reasons,
            "records": records,
            "candidates": candidates,
            "source_refs": source_refs,
            "warnings": warnings,
            "gate_1": self._gate1_summary(),
            "identity_disclaimer": IDENTITY_DISCLAIMER,
        }

    def correlate(self, case_id: str, phone: str) -> dict[str, Any]:
        """Link CDR, IPDR and CAF rows via observed shared identifiers only."""
        lookup = self.lookup(case_id, phone)
        if lookup["match_status"] != "exact":
            return {
                "case_id": case_id,
                "phone": phone,
                "correlation_status": "blocked_by_ambiguity",
                "lookup": lookup,
                "links": [],
                "source_refs": [],
                "identity_disclaimer": IDENTITY_DISCLAIMER,
            }
        matched_ids = {r["evidence_id"] for r in lookup["records"]}
        rows = [r for r in self._bound_rows(case_id)]
        cdr = [r for r in rows if r.source_type == "CDR" and r.evidence_id in matched_ids]
        ipdr = [r for r in rows if r.source_type == "IPDR" and r.evidence_id in matched_ids]
        caf = [r for r in rows if r.source_type == "CAF" and r.evidence_id in matched_ids]

        imeis = {
            (r.fields.get("IMEI") or "") for r in (cdr + ipdr) if r.fields.get("IMEI")
        }
        # Discover additional CDR/IPDR rows linked through the same IMEI.
        imei_cdr = [
            r for r in rows
            if r.source_type == "CDR" and r.fields.get("IMEI") in imeis
            and r.evidence_id not in matched_ids
        ]
        imei_ipdr = [
            r for r in rows
            if r.source_type == "IPDR" and r.fields.get("IMEI") in imeis
            and r.evidence_id not in matched_ids
        ]

        links: list[dict[str, Any]] = []
        for cdr_row in cdr + imei_cdr:
            cdr_time = _row_timestamp(cdr_row)
            for ipdr_row in ipdr + imei_ipdr:
                start = _parse_ts(ipdr_row.timestamps.get("session_start_ist"), "%Y-%m-%d %H:%M:%S")
                end = _parse_ts(ipdr_row.timestamps.get("session_end_ist"), "%Y-%m-%d %H:%M:%S")
                shared = []
                if cdr_row.fields.get("IMEI") and cdr_row.fields.get("IMEI") == ipdr_row.fields.get("IMEI"):
                    shared.append("IMEI")
                temporal_overlap = bool(
                    cdr_time and start and end and (start - timedelta(minutes=30)) <= cdr_time <= (end + timedelta(minutes=30))
                )
                if temporal_overlap:
                    shared.append("timestamp_window")
                if shared:
                    links.append(
                        {
                            "link_type": "CDR_IPDR",
                            "shared_identifiers": shared,
                            "evidence_ids": [cdr_row.evidence_id, ipdr_row.evidence_id],
                            "source_refs": [self._source_ref(cdr_row), self._source_ref(ipdr_row)],
                            "temporal_overlap": temporal_overlap,
                        }
                    )
        for caf_row in caf:
            for row in cdr + ipdr + imei_cdr + imei_ipdr:
                links.append(
                    {
                        "link_type": f"CAF_{row.source_type}",
                        "shared_identifiers": ["phone_identifier"],
                        "evidence_ids": [caf_row.evidence_id, row.evidence_id],
                        "source_refs": [self._source_ref(caf_row), self._source_ref(row)],
                        "temporal_overlap": None,
                    }
                )
        return {
            "case_id": case_id,
            "phone": phone,
            "correlation_status": "completed_with_shared_identifiers" if links else "no_links_found",
            "lookup_match_status": lookup["match_status"],
            "shared_identifier_categories": sorted(
                {item for link in links for item in link["shared_identifiers"]}
            ),
            "links": links,
            "source_refs": lookup["source_refs"],
            "warnings": lookup["warnings"] + [
                "Correlation reflects shared identifiers in mock records only; it is not proof of identity or conduct."
            ],
            "identity_disclaimer": IDENTITY_DISCLAIMER,
        }
