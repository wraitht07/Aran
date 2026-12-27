"""Shared pytest fixtures using purely fictional sample data."""

from __future__ import annotations

import hashlib
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from src.backend.auth import hash_password
from src.backend.config import BackendConfig, PROJECT_ROOT
from src.backend.main import create_app

DEMO_PASSWORD = "fictional-demo-pass"

CDR_TEXT = """# FICTIONAL TEST CDR EXTRACT
Caller_Number,Called_Number,Call_Date,Call_Time,Duration_Sec,Call_Type,IMEI,IMSI,Cell_ID,Operator,Case_Tag
9000011111,9000022222,2026-01-10,10:00:00,120,OUTGOING,111111111111111,404000000000001,CELL-A,FictionalTel ONE,FIR_TEST_1
9000011111,9000022222,2026-01-10,10:30:00,,OUTGOING,111111111111111,404000000000001,CELL-A,FictionalTel ONE,FIR_TEST_1
9000033333,9000022222,2026-01-10,11:00:00,60,INCOMING,222222222222222,404000000000002,CELL-B,FictionalTel TWO,FIR_TEST_1
9000011111,9000044444,2026-01-09,09:00:00,90,OUTGOING,111111111111111,404000000000001,CELL-A,FictionalTel ONE,FIR_TEST_2_CONFLICT
BROKEN_ROW,9000022222
"""

IPDR_TEXT = """MSISDN,IMEI,Source_IP,Source_Port,Destination_IP,Destination_Port,Session_Start_IST,Session_End_IST,Bytes_Up,Bytes_Down,ISP_Name
9000011111,111111111111111,10.0.0.1,5000,10.0.0.2,443,2026-01-10 09:55:00,2026-01-10 10:45:00,1000,2000,Fictional ISP ONE
9000011111,111111111111111,10.0.0.3,5001,10.0.0.2,443,2026-01-10 10:20:00,2026-01-10 10:25:00,500,600,Fictional ISP (CONFLICTING_ISP)
9000033333,222222222222222,10.0.0.9,5002,10.0.0.2,443,2026-01-10 11:00:00,2026-01-10 10:50:00,100,200,Fictional ISP TWO
9000011111,111111111111111,10.0.0.1,5003,MISSING_DEST_IP
"""

CAF_TEXT = """Mobile_Number,Subscriber_Name,Father_Name,Address,ID_Proof_Type,ID_Last4,Activation_Date,Operator,Circle,Status
9000011111,Fictional Subscriber A,Parent A,1 Test Street,Aadhaar,0001,2025-01-01,FictionalTel ONE,Test Circle,ACTIVE
9000022222,Fictional Subscriber B,Parent B,2 Test Street,Voter_ID,0002,2025-02-02,FictionalTel TWO,Test Circle,ACTIVE
9000011111,Fictional Subscriber A DUPLICATE,Parent A,3 Old Street,Aadhaar,0001,2025-01-01,Fictional ISP OTHER,Test Circle,CONFLICT_ISP
9000055555,UNREADABLE_SMUDGE,UNKNOWN,Smudged scan,Aadhaar,XXXX,2025-03-03,FictionalTel ONE,Test Circle,SUSPENDED
"""

MASKED_CAF_TEXT = CAF_TEXT + "90000XXXXX,Masked Record,Unknown,4 Test Street,PAN,9999,2025-04-04,FictionalTel ONE,Test Circle,SUSPENDED\n"


def make_config(tmp_path: Path, *, masked: bool = False) -> BackendConfig:
    samples = tmp_path / "samples"
    samples.mkdir(parents=True, exist_ok=True)
    cdr = samples / "CDR.csv"
    ipdr = samples / "IPDR.csv"
    caf = samples / "CAF.csv"
    cdr.write_text(CDR_TEXT, encoding="utf-8")
    ipdr.write_text(IPDR_TEXT, encoding="utf-8")
    caf.write_text(MASKED_CAF_TEXT if masked else CAF_TEXT, encoding="utf-8")

    digest, salt = hash_password(DEMO_PASSWORD)
    import json

    (tmp_path / "auth.json").write_text(
        json.dumps(
            {
                "demo_notice": "fictional test credentials",
                "users": {
                    "io.test": {
                        "user_id": "USR-IO-01",
                        "role": "IO",
                        "display_name": "Fictional IO",
                        "salt": salt,
                        "password_hash": digest,
                    },
                    "admin.test": {
                        "user_id": "USR-ADMIN-01",
                        "role": "Admin",
                        "display_name": "Fictional Admin",
                        "salt": salt,
                        "password_hash": digest,
                    },
                },
            }
        ),
        encoding="utf-8",
    )
    return BackendConfig(
        project_root=PROJECT_ROOT,
        data_dir=tmp_path,
        samples_dir=samples,
        cases_file=tmp_path / "cases.json",
        auth_file=tmp_path / "auth.json",
        activity_file=tmp_path / "activity.json",
        documents_file=tmp_path / "documents.json",
        evidence_integrity_file=tmp_path / "evidence_integrity.json",
        evidence_bindings_file=tmp_path / "evidence_bindings.json",
        evidence_memory_file=tmp_path / "evidence_memory.json",
        agent_memory_file=tmp_path / "memory" / "agent_memory.json",
        cdr_file=cdr,
        ipdr_file=ipdr,
        caf_file=caf,
        max_attempts_per_tool=3,
        max_action_cycles=3,
        tool_timeout_seconds=0.5,
    )


@pytest.fixture
def config(tmp_path: Path) -> BackendConfig:
    return make_config(tmp_path)


@pytest.fixture
def client(config: BackendConfig) -> TestClient:
    return TestClient(create_app(config))


@pytest.fixture
def io_headers(client: TestClient) -> dict[str, str]:
    response = client.post(
        "/auth/login", json={"username": "io.test", "password": DEMO_PASSWORD}
    )
    assert response.status_code == 200
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


@pytest.fixture
def admin_headers(client: TestClient) -> dict[str, str]:
    response = client.post(
        "/auth/login", json={"username": "admin.test", "password": DEMO_PASSWORD}
    )
    assert response.status_code == 200
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def create_fictional_case(client: TestClient, headers: dict[str, str], **overrides: str) -> str:
    payload = {
        "title": "Fictional test case",
        "fir_number": "FIR_TEST_1",
        "assigned_io": "USR-IO-01",
        "folder_ref": "CASE_FOLDER_FICTIONAL_1",
        "case_tags": ["FIR_TEST_1"],
    }
    payload.update(overrides)
    response = client.post("/cases", json=payload, headers=headers)
    assert response.status_code == 201, response.text
    return response.json()["case"]["case_id"]


def file_sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()
