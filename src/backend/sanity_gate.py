"""Gate 1 — deterministic evidence validation before any evidence is used.

Schemas below are derived from the actual supplied mock CSV files in
data/CDR, data/IPDR and data/CAF. This gate checks file existence,
readability, CSV format, required columns and per-record validity. It never
fabricates or repairs missing information; it preserves source line numbers
and references for every issue.
"""

from __future__ import annotations

import csv
import hashlib
import re
from dataclasses import asdict, dataclass, field
from datetime import datetime
from pathlib import Path
from typing import Any

PHONE_EXACT = re.compile(r"^[6-9]\d{9}$")
PHONE_MASKED = re.compile(r"^[6-9]\d{4}X{5}$")
CONFLICT_MARKER = re.compile(r"CONFLICT|CORRUPT|MISSING_|UNREADABLE|SMUDGE|UNKNOWN", re.IGNORECASE)

SCHEMAS: dict[str, dict[str, Any]] = {
    "CDR": {
        "filename": "CDR.csv",
        "expected_columns": [
            "Caller_Number", "Called_Number", "Call_Date", "Call_Time",
            "Duration_Sec", "Call_Type", "IMEI", "IMSI", "Cell_ID",
            "Operator", "Case_Tag",
        ],
        "required_columns": [
            "Caller_Number", "Called_Number", "Call_Date", "Call_Time",
            "Call_Type", "IMEI", "Operator", "Case_Tag",
        ],
        "phone_fields": ["Caller_Number", "Called_Number"],
        "timestamp_fields": ["Call_Date", "Call_Time"],
    },
    "IPDR": {
        "filename": "IPDR.csv",
        "expected_columns": [
            "MSISDN", "IMEI", "Source_IP", "Source_Port", "Destination_IP",
            "Destination_Port", "Session_Start_IST", "Session_End_IST",
            "Bytes_Up", "Bytes_Down", "ISP_Name",
        ],
        "required_columns": [
            "MSISDN", "IMEI", "Source_IP", "Source_Port", "Destination_IP",
            "Destination_Port", "Session_Start_IST", "Session_End_IST",
            "Bytes_Up", "Bytes_Down", "ISP_Name",
        ],
        "phone_fields": ["MSISDN"],
        "timestamp_fields": ["Session_Start_IST", "Session_End_IST"],
    },
    "CAF": {
        "filename": "CAF.csv",
        "expected_columns": [
            "Mobile_Number", "Subscriber_Name", "Father_Name", "Address",
            "ID_Proof_Type", "ID_Last4", "Activation_Date", "Operator",
            "Circle", "Status",
        ],
        "required_columns": [
            "Mobile_Number", "Subscriber_Name", "ID_Proof_Type",
            "Activation_Date", "Operator", "Status",
        ],
        "phone_fields": ["Mobile_Number"],
        "timestamp_fields": ["Activation_Date"],
    },
}


@dataclass
class ValidatedRow:
    evidence_id: str
    source_type: str
    source_file: str
    source_line: int
    fields: dict[str, Any]
    valid: bool
    issues: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    timestamps: dict[str, str] = field(default_factory=dict)

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass
class ValidationResult:
    gate: str = "gate_1_sanity"
    source_type: str = ""
    source_file: str = ""
    exists: bool = False
    readable: bool = False
    format_valid: bool = False
    sha256: str | None = None
    file_size: int | None = None
    expected_columns: list[str] = field(default_factory=list)
    actual_columns: list[str] = field(default_factory=list)
    missing_columns: list[str] = field(default_factory=list)
    records_total: int = 0
    valid_records: int = 0
    invalid_records: list[dict[str, Any]] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    header_comments: list[str] = field(default_factory=list)
    rows: list[ValidatedRow] = field(default_factory=list)
    status: str = "rejected"
    errors: list[str] = field(default_factory=list)

    def to_dict(self, include_rows: bool = True) -> dict[str, Any]:
        data = asdict(self)
        if not include_rows:
            data["rows"] = []
        return data


def sha256_file(path: Path) -> tuple[str, int]:
    digest = hashlib.sha256()
    size = 0
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(65536), b""):
            digest.update(chunk)
            size += len(chunk)
    return digest.hexdigest(), size


def _parse_datetime(value: str, fmt: str) -> datetime | None:
    try:
        return datetime.strptime(value.strip(), fmt)
    except (ValueError, AttributeError):
        return None


def _clean(value: Any) -> str | None:
    if value is None:
        return None
    text = str(value).strip()
    return text or None


def _check_row(
    source_type: str,
    raw: dict[str, Any],
    source_line: int,
    source_file: str,
    schema: dict[str, Any],
) -> ValidatedRow:
    issues: list[str] = []
    warnings: list[str] = []
    fields: dict[str, str | None] = {}
    for column in schema["expected_columns"]:
        fields[column] = _clean(raw.get(column))

    # csv.DictReader stores overflow columns under None when a row has too many.
    if None in raw:
        warnings.append("row_has_extra_columns")

    for column in schema["required_columns"]:
        if fields.get(column) is None:
            issues.append(f"missing_required_field:{column}")

    for column in schema["phone_fields"]:
        value = fields.get(column)
        if value is None:
            continue
        if PHONE_EXACT.fullmatch(value):
            continue
        if PHONE_MASKED.fullmatch(value):
            warnings.append(f"masked_identifier:{column}")
        else:
            issues.append(f"invalid_identifier:{column}")

    for column, value in fields.items():
        if value and CONFLICT_MARKER.search(value):
            warnings.append("conflict_or_unreadable_marker_present")

    timestamps: dict[str, str] = {}
    if source_type == "CDR":
        date_val, time_val = fields.get("Call_Date"), fields.get("Call_Time")
        if date_val and _parse_datetime(date_val, "%Y-%m-%d") is None:
            issues.append("invalid_call_date")
        if time_val and _parse_datetime(time_val, "%H:%M:%S") is None:
            issues.append("invalid_call_time")
        if date_val and time_val:
            timestamps["call_timestamp"] = f"{date_val} {time_val}"
        duration = fields.get("Duration_Sec")
        if duration is None:
            warnings.append("missing_duration_sec")
        elif not duration.isdigit():
            issues.append("invalid_duration_sec")
        if fields.get("Call_Type") and fields["Call_Type"].upper() not in {"INCOMING", "OUTGOING", "MISSED"}:
            warnings.append("unrecognised_call_type")

    elif source_type == "IPDR":
        start_val, end_val = fields.get("Session_Start_IST"), fields.get("Session_End_IST")
        start = _parse_datetime(start_val, "%Y-%m-%d %H:%M:%S") if start_val else None
        end = _parse_datetime(end_val, "%Y-%m-%d %H:%M:%S") if end_val else None
        if start_val and start is None:
            issues.append("invalid_session_start")
        if end_val and end is None:
            issues.append("invalid_session_end")
        if start and end and end < start:
            issues.append("session_end_before_start")
        if start_val:
            timestamps["session_start_ist"] = start_val
        if end_val:
            timestamps["session_end_ist"] = end_val
        for column in ("Source_Port", "Destination_Port", "Bytes_Up", "Bytes_Down"):
            value = fields.get(column)
            if value is not None and not value.isdigit():
                issues.append(f"invalid_numeric:{column}")

    elif source_type == "CAF":
        activation = fields.get("Activation_Date")
        if activation and _parse_datetime(activation, "%Y-%m-%d") is None:
            issues.append("invalid_activation_date")
        if activation:
            timestamps["activation_date"] = activation
        if fields.get("ID_Last4") == "XXXX" or fields.get("Subscriber_Name") == "UNREADABLE_SMUDGE":
            warnings.append("partially_illegible_caf")

    evidence_id = f"{source_type}-{source_line:04d}"
    return ValidatedRow(
        evidence_id=evidence_id,
        source_type=source_type,
        source_file=source_file,
        source_line=source_line,
        fields=fields,
        valid=not issues,
        issues=issues,
        warnings=warnings,
        timestamps=timestamps,
    )


def validate_evidence_file(source_type: str, path: Path) -> ValidationResult:
    """Validate a supplied CSV file and return a structured Gate 1 result."""
    if source_type not in SCHEMAS:
        return ValidationResult(
            source_type=source_type,
            source_file=path.name,
            errors=[f"unknown_source_type:{source_type}"],
            status="rejected",
        )
    schema = SCHEMAS[source_type]
    result = ValidationResult(
        source_type=source_type,
        source_file=path.name,
        expected_columns=list(schema["expected_columns"]),
    )
    try:
        resolved = path.resolve()
    except OSError:
        result.errors.append("invalid_path")
        return result

    if not resolved.is_file():
        result.errors.append("file_not_found")
        return result
    if resolved.suffix.lower() != ".csv":
        result.errors.append("unsupported_file_format:expected_csv")
        return result

    try:
        result.sha256, result.file_size = sha256_file(resolved)
        result.exists = True
        with resolved.open("r", encoding="utf-8-sig", newline="") as handle:
            lines = handle.readlines()
    except (OSError, UnicodeDecodeError) as exc:
        result.errors.append(f"unreadable_file:{type(exc).__name__}")
        return result
    result.readable = True
    if not lines:
        result.errors.append("empty_file")
        return result

    # The supplied CDR carries leading '#' comment header lines.
    comment_lines: list[str] = []
    first_data_index = 0
    for index, line in enumerate(lines):
        if line.lstrip().startswith("#"):
            comment_lines.append(line.strip())
            first_data_index = index + 1
        else:
            break
    result.header_comments = comment_lines
    header_line = first_data_index + 1

    try:
        reader = csv.DictReader(lines[first_data_index:])
        actual_columns = [c.strip() for c in (reader.fieldnames or [])]
    except csv.Error as exc:
        result.errors.append(f"csv_header_error:{exc}")
        result.format_valid = False
        return result
    result.actual_columns = actual_columns
    result.format_valid = bool(actual_columns)
    result.missing_columns = [
        c for c in schema["required_columns"] if c not in actual_columns
    ]
    if not result.format_valid or result.missing_columns:
        result.errors.append(
            "missing_required_columns:" + ",".join(result.missing_columns)
            if result.missing_columns
            else "missing_csv_header"
        )
        return result

    # Normalize DictReader keys in case of header whitespace.
    for index, raw in enumerate(reader, start=header_line + 1):
        normalized = {
            (key.strip() if isinstance(key, str) else key): value
            for key, value in raw.items()
        }
        row = _check_row(source_type, normalized, index, resolved.name, schema)
        result.records_total += 1
        result.rows.append(row)
        if row.valid:
            result.valid_records += 1
        else:
            result.invalid_records.append(
                {
                    "evidence_id": row.evidence_id,
                    "source_file": row.source_file,
                    "source_line": row.source_line,
                    "issues": row.issues,
                    "preserved_fields": row.fields,
                }
            )
        for warning in row.warnings:
            result.warnings.append(
                {
                    "evidence_id": row.evidence_id,
                    "source_file": row.source_file,
                    "source_line": row.source_line,
                    "warning": warning,
                }
            )

    if result.records_total == 0:
        result.errors.append("no_data_records")
        result.status = "rejected"
    elif result.valid_records == 0:
        result.errors.append("no_valid_records")
        result.status = "rejected"
    else:
        result.status = "passed_with_warnings" if (result.warnings or result.invalid_records) else "passed"
    return result
