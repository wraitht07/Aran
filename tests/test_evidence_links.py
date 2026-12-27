"""Evidence linking, integrity hashing and case scoping on fictional data."""

from pathlib import Path

from src.backend.config import BackendConfig
from src.backend.evidence_store import EvidenceStore
from tests.conftest import CDR_TEXT, CAF_TEXT, IPDR_TEXT, file_sha256
from tests.conftest import create_fictional_case


def test_binding_excludes_other_fir_tags_and_invalid_rows(config, io_headers, client):
    case_id = create_fictional_case(client, io_headers)
    store = EvidenceStore(config)
    binding = store.bind_case(case_id, ["FIR_TEST_1"])
    assert "CDR-0003" in binding["evidence_ids"]
    assert "CDR-0006" not in binding["evidence_ids"]  # FIR_TEST_2_CONFLICT
    assert "CDR-0007" not in binding["evidence_ids"]  # corrupt row
    assert "IPDR-0005" not in binding["evidence_ids"]  # session_end_before_start
    evidence = store.list_evidence(case_id)
    assert len(evidence["records"]) == 9  # 3 CDR + 2 IPDR + 4 CAF valid bound records
    assert len(evidence["excluded_invalid_records"]) == 3
    for record in evidence["records"]:
        assert record["source_file"] and record["evidence_id"]
        assert "timestamps" in record


def test_exact_phone_lookup_returns_cdr_and_caf_with_source_refs(config, io_headers, client):
    case_id = create_fictional_case(client, io_headers)
    store = EvidenceStore(config)
    result = store.lookup(case_id, "9000022222")
    assert result["match_status"] == "exact"
    types = {r["source_type"] for r in result["records"]}
    assert types == {"CDR", "CAF"}
    assert {"CDR-0003", "CDR-0004", "CDR-0005", "CAF-0003"} == {
        r["evidence_id"] for r in result["records"]
    }
    assert len(result["source_refs"]) == len(result["records"])
    assert result["candidates"][0]["subscriber_name"] == "Fictional Subscriber B"
    assert result["identity_disclaimer"]


def test_unknown_phone_returns_no_match_without_fabrication(config, io_headers, client):
    case_id = create_fictional_case(client, io_headers)
    result = EvidenceStore(config).lookup(case_id, "9000099999")
    assert result["match_status"] == "no_match"
    assert result["records"] == []
    assert result["candidates"] == []
    assert result["source_refs"] == []


def test_no_caf_match_is_exact_not_ambiguous(config, io_headers, client):
    case_id = create_fictional_case(client, io_headers)
    result = EvidenceStore(config).lookup(case_id, "9000033333")
    assert result["match_status"] == "exact"
    assert "no_caf_candidate_found_for_phone" in result["warnings"]
    assert result["candidates"] == []
    assert {r["source_type"] for r in result["records"]} == {"CDR"}


def test_ambiguous_caf_candidates_and_conflicting_isp_reported(config, io_headers, client):
    case_id = create_fictional_case(client, io_headers)
    result = EvidenceStore(config).lookup(case_id, "9000011111")
    assert result["match_status"] == "ambiguous"
    assert "multiple_conflicting_caf_candidates" in result["ambiguous_reasons"]
    assert "conflicting_ipdr_isp_records" in result["ambiguous_reasons"]
    assert len(result["candidates"]) == 2
    selected = EvidenceStore(config).lookup(case_id, "9000011111", candidate_id="CAF-CAND-2")
    assert len(selected["candidates"]) == 1
    assert selected["candidates"][0]["subscriber_name"] == "Fictional Subscriber A DUPLICATE"


def test_masked_identifier_is_not_exact_match(tmp_path):
    cfg = make_masked_config(tmp_path)
    store = EvidenceStore(cfg)
    case_id = "CASE-MASK-1"
    result = store.lookup(case_id, "90000XXXXX")
    assert result["match_status"] == "ambiguous"
    assert result["reason"] == "masked_identifier_cannot_be_exact_matched"
    assert result["records"] == []
    assert any(h["evidence_id"] == "CAF-0006" for h in result["non_exact_hints"])


def test_cdr_ipdr_correlation_uses_actual_shared_identifiers(tmp_path):
    # Clean single-candidate fictional dataset for a deterministic CDR<->IPDR link.
    samples = tmp_path / "samples"
    samples.mkdir()
    (samples / "CDR.csv").write_text(
        "Caller_Number,Called_Number,Call_Date,Call_Time,Duration_Sec,Call_Type,IMEI,IMSI,Cell_ID,Operator,Case_Tag\n"
        "9000111222,9000222333,2026-02-01,12:00:00,100,OUTGOING,999999999999999,404000000000009,CELL-Z,FictionalTel ONE,FIR_CLEAN\n",
        encoding="utf-8",
    )
    (samples / "IPDR.csv").write_text(
        "MSISDN,IMEI,Source_IP,Source_Port,Destination_IP,Destination_Port,Session_Start_IST,Session_End_IST,Bytes_Up,Bytes_Down,ISP_Name\n"
        "9000111222,999999999999999,10.1.1.1,5000,10.1.1.2,443,2026-02-01 11:55:00,2026-02-01 12:30:00,10,20,Fictional ISP ONE\n",
        encoding="utf-8",
    )
    (samples / "CAF.csv").write_text(
        "Mobile_Number,Subscriber_Name,Father_Name,Address,ID_Proof_Type,ID_Last4,Activation_Date,Operator,Circle,Status\n"
        "9000111222,Fictional Clean Subscriber,Parent Z,9 Test Street,Aadhaar,0009,2025-01-01,FictionalTel ONE,Test Circle,ACTIVE\n",
        encoding="utf-8",
    )
    from src.backend.auth import hash_password
    import json

    digest, salt = hash_password("fictional-pass")
    (tmp_path / "auth.json").write_text(
        json.dumps({"users": {"io": {"user_id": "U1", "role": "IO", "salt": salt, "password_hash": digest}}}),
        encoding="utf-8",
    )
    cfg = BackendConfig(
        project_root=Path(__file__).resolve().parents[1],
        data_dir=tmp_path, samples_dir=samples,
        cases_file=tmp_path / "cases.json", auth_file=tmp_path / "auth.json",
        activity_file=tmp_path / "activity.json", documents_file=tmp_path / "documents.json",
        evidence_integrity_file=tmp_path / "integrity.json",
        evidence_bindings_file=tmp_path / "bindings.json",
        evidence_memory_file=tmp_path / "evmem.json",
        agent_memory_file=tmp_path / "memory.json",
        cdr_file=samples / "CDR.csv", ipdr_file=samples / "IPDR.csv", caf_file=samples / "CAF.csv",
    )
    store = EvidenceStore(cfg)
    result = store.correlate("CASE-CLEAN-1", "9000111222")
    assert result["correlation_status"].startswith("completed")
    cdr_ipdr_links = [link for link in result["links"] if link["link_type"] == "CDR_IPDR"]
    assert len(cdr_ipdr_links) == 1
    assert "IMEI" in cdr_ipdr_links[0]["shared_identifiers"]
    assert "timestamp_window" in cdr_ipdr_links[0]["shared_identifiers"]
    assert cdr_ipdr_links[0]["evidence_ids"] == ["CDR-0002", "IPDR-0002"]
    assert len(result["source_refs"]) == 3


def test_integrity_records_sha256_size_timestamp_and_case(config):
    store = EvidenceStore(config)
    integrity = store.integrity_for_case("CASE-INT-1")
    assert integrity["CDR"]["original_filename"] == "CDR.csv"
    assert integrity["CDR"]["sha256"] == file_sha256(config.cdr_file)
    assert integrity["CDR"]["file_size"] == config.cdr_file.stat().st_size
    assert integrity["CDR"]["case_id"] == "CASE-INT-1"
    assert integrity["CDR"]["imported_at"]
    assert integrity["CDR"]["source_modified_since_binding"] is False
    assert integrity["IPDR"]["sha256"] == file_sha256(config.ipdr_file)
    assert integrity["CAF"]["sha256"] == file_sha256(config.caf_file)


def test_case_isolation_for_evidence_ids(config, io_headers, client):
    case_a = create_fictional_case(client, io_headers, title="Case A")
    case_b = create_fictional_case(client, io_headers, title="Case B", folder_ref="CASE_FOLDER_FICTIONAL_2")
    store = EvidenceStore(config)
    a_ids = set(store.bind_case(case_a, ["FIR_TEST_1"])["evidence_ids"])
    b_ids = set(store.bind_case(case_b, ["FIR_TEST_1"])["evidence_ids"])
    assert a_ids == b_ids  # shared sample sources, but views are case-keyed
    # Cross-case evidence lookup through an API request for a different case is blocked.
    response = client.get(
        f"/cases/{case_a}/evidence/search",
        params={"evidence_id": "CDR-0006"},  # tagged for another FIR, excluded from both cases
        headers=io_headers,
    )
    assert response.status_code == 200
    assert response.json()["match_status"] == "unavailable"


def make_masked_config(tmp_path: Path) -> BackendConfig:
    from src.backend.auth import hash_password
    import json

    samples = tmp_path / "samples"
    samples.mkdir(exist_ok=True)
    (samples / "CDR.csv").write_text(CDR_TEXT, encoding="utf-8")
    (samples / "IPDR.csv").write_text(IPDR_TEXT, encoding="utf-8")
    (samples / "CAF.csv").write_text(CAF_TEXT + "90000XXXXX,Masked Record,Unknown,4 Test Street,PAN,9999,2025-04-04,FictionalTel ONE,Test Circle,SUSPENDED\n", encoding="utf-8")
    digest, salt = hash_password("fictional-pass")
    (tmp_path / "auth.json").write_text(
        json.dumps({"users": {"io": {"user_id": "U1", "role": "IO", "salt": salt, "password_hash": digest}}}),
        encoding="utf-8",
    )
    return BackendConfig(
        project_root=Path(__file__).resolve().parents[1],
        data_dir=tmp_path, samples_dir=samples,
        cases_file=tmp_path / "cases.json", auth_file=tmp_path / "auth.json",
        activity_file=tmp_path / "activity.json", documents_file=tmp_path / "documents.json",
        evidence_integrity_file=tmp_path / "integrity.json",
        evidence_bindings_file=tmp_path / "bindings.json",
        evidence_memory_file=tmp_path / "evmem.json",
        agent_memory_file=tmp_path / "memory.json",
        cdr_file=samples / "CDR.csv", ipdr_file=samples / "IPDR.csv", caf_file=samples / "CAF.csv",
    )
