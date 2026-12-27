"""Gate 1 — evidence validation behaviour on fictional datasets."""

from pathlib import Path

from src.backend.sanity_gate import SCHEMAS, validate_evidence_file


def test_valid_fictional_cdr_keeps_header_comments_and_marks_malformed_rows(config):
    result = validate_evidence_file("CDR", config.cdr_file)
    assert result.status == "passed_with_warnings"
    assert result.exists and result.readable and result.format_valid
    assert result.missing_columns == []
    assert result.records_total == 5
    assert result.valid_records == 4  # one row has only a missing duration warning
    assert len(result.invalid_records) == 1  # corrupt row
    assert result.header_comments == ["# FICTIONAL TEST CDR EXTRACT"]
    corrupt = [r for r in result.invalid_records if r["evidence_id"] == "CDR-0007"][0]
    assert "invalid_identifier:Caller_Number" in corrupt["issues"]
    assert corrupt["source_file"] == "CDR.csv"
    assert corrupt["source_line"] == 7
    assert corrupt["preserved_fields"]["Called_Number"] == "9000022222"
    assert any(w["warning"] == "missing_duration_sec" for w in result.warnings)


def test_missing_file_and_wrong_format_are_rejected(tmp_path, config):
    missing = validate_evidence_file("CDR", tmp_path / "does_not_exist.csv")
    assert missing.status == "rejected"
    assert "file_not_found" in missing.errors

    pdf = tmp_path / "cdr.pdf"
    pdf.write_text("not a csv", encoding="utf-8")
    wrong = validate_evidence_file("CDR", pdf)
    assert wrong.status == "rejected"
    assert "unsupported_file_format:expected_csv" in wrong.errors


def test_missing_required_columns_rejects_file(tmp_path):
    broken = tmp_path / "IPDR.csv"
    broken.write_text("MSISDN,IMEI\n9000011111,111111111111111\n", encoding="utf-8")
    result = validate_evidence_file("IPDR", broken)
    assert result.status == "rejected"
    assert "Session_Start_IST" in result.missing_columns
    assert "Destination_IP" in result.missing_columns
    assert result.rows == []


def test_empty_file_rejected(tmp_path):
    empty = tmp_path / "CAF.csv"
    empty.write_text("", encoding="utf-8")
    assert validate_evidence_file("CAF", empty).status == "rejected"


def test_ipdr_temporal_inconsistency_and_truncation_detected(config):
    result = validate_evidence_file("IPDR", config.ipdr_file)
    assert result.status == "passed_with_warnings"
    invalid = {r["evidence_id"]: r for r in result.invalid_records}
    assert "session_end_before_start" in invalid["IPDR-0004"]["issues"]
    assert "missing_required_field:ISP_Name" in invalid["IPDR-0005"]["issues"]
    assert result.valid_records == 2


def test_caf_illegible_records_flagged_not_fabricated(config):
    result = validate_evidence_file("CAF", config.caf_file)
    assert result.status == "passed_with_warnings"
    assert result.valid_records == 4
    warnings = [w["warning"] for w in result.warnings]
    assert "partially_illegible_caf" in warnings
    assert "conflict_or_unreadable_marker_present" in warnings
    smudge = [r for r in result.rows if r.fields["Mobile_Number"] == "9000055555"][0]
    assert smudge.fields["ID_Last4"] == "XXXX"


def test_schemas_match_actual_supplied_columns():
    assert "Caller_Number" in SCHEMAS["CDR"]["expected_columns"]
    assert "MSISDN" in SCHEMAS["IPDR"]["expected_columns"]
    assert "Mobile_Number" in SCHEMAS["CAF"]["expected_columns"]
