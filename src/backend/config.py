"""Project-root-relative configuration for the Aran prototype backend.

All paths are resolved relative to the repository root (never the current
terminal directory). Individual paths may be overridden with environment
variables so tests and deployments can use isolated data directories.
"""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[2]


def _env_path(var: str, default: Path) -> Path:
    raw = os.environ.get(var)
    if not raw:
        return default
    candidate = Path(raw).expanduser()
    if not candidate.is_absolute():
        candidate = PROJECT_ROOT / candidate
    return candidate.resolve()


@dataclass(frozen=True)
class BackendConfig:
    """Resolved filesystem locations and simple runtime limits."""

    project_root: Path
    data_dir: Path
    samples_dir: Path
    cases_file: Path
    auth_file: Path
    activity_file: Path
    documents_file: Path
    evidence_integrity_file: Path
    evidence_bindings_file: Path
    evidence_memory_file: Path
    agent_memory_file: Path
    cdr_file: Path
    ipdr_file: Path
    caf_file: Path

    # Bounded simulated agent settings (deliberately independent of each other).
    max_attempts_per_tool: int = 3
    max_action_cycles: int = 3
    tool_timeout_seconds: float = 2.0
    session_ttl_seconds: int = 8 * 60 * 60
    cors_origins: tuple[str, ...] = (
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:8000",
        "http://127.0.0.1:8000",
    )

    @classmethod
    def from_env(cls) -> "BackendConfig":
        root = PROJECT_ROOT
        data = _env_path("ARAN_DATA_DIR", root / "data")
        samples = _env_path("ARAN_SAMPLES_DIR", data / "samples")

        def sample(name: str, original: Path) -> Path:
            """Prefer canonical data/samples/<NAME>.csv, fall back to supplied file."""
            alias = samples / name
            if alias.is_file():
                return alias.resolve()
            return original.resolve()

        return cls(
            project_root=root,
            data_dir=data,
            samples_dir=samples,
            cases_file=_env_path("ARAN_CASES_FILE", data / "cases.json"),
            auth_file=_env_path("ARAN_AUTH_FILE", data / "auth.json"),
            activity_file=_env_path("ARAN_ACTIVITY_FILE", data / "activity.json"),
            documents_file=_env_path("ARAN_DOCUMENTS_FILE", data / "documents.json"),
            evidence_integrity_file=_env_path(
                "ARAN_EVIDENCE_INTEGRITY_FILE", data / "evidence_integrity.json"
            ),
            evidence_bindings_file=_env_path(
                "ARAN_EVIDENCE_BINDINGS_FILE", data / "evidence_bindings.json"
            ),
            evidence_memory_file=_env_path(
                "ARAN_EVIDENCE_MEMORY_FILE", data / "evidence_memory.json"
            ),
            agent_memory_file=_env_path(
                "ARAN_AGENT_MEMORY_FILE", data / "memory" / "agent_memory.json"
            ),
            cdr_file=sample("CDR.csv", data / "CDR" / "cdr_sample.csv"),
            ipdr_file=sample("IPDR.csv", data / "IPDR" / "ipdr_sample.csv"),
            caf_file=sample("CAF.csv", data / "CAF" / "caf_sample.csv"),
            max_attempts_per_tool=int(os.environ.get("ARAN_MAX_ATTEMPTS", "3")),
            max_action_cycles=int(os.environ.get("ARAN_MAX_CYCLES", "3")),
            tool_timeout_seconds=float(os.environ.get("ARAN_TOOL_TIMEOUT", "2.0")),
            session_ttl_seconds=int(os.environ.get("ARAN_SESSION_TTL", "28800")),
        )


def ensure_within(root: Path, candidate: Path) -> Path:
    """Verify that candidate resolves inside root; never trust arbitrary paths."""
    resolved_root = root.resolve()
    resolved = candidate.resolve()
    try:
        resolved.relative_to(resolved_root)
    except ValueError as exc:
        raise ValueError("Path escapes the configured Aran data directory") from exc
    return resolved
