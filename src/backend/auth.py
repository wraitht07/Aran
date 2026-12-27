"""Clearly isolated mock authentication for local demonstration only.

Passwords are never stored in plaintext: auth.json holds PBKDF2-HMAC-SHA256
hashes with per-user random salts. Sessions are in-memory tokens that reset
when the backend restarts. This is NOT production authentication.
"""

from __future__ import annotations

import hashlib
import hmac
import secrets
import time
import uuid
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from .config import BackendConfig
from .json_store import read_json, write_json

PBKDF2_ITERATIONS = 120_000


class AuthError(Exception):
    """Base error for mock authentication and role checks."""


class InvalidCredentials(AuthError):
    pass


class Unauthorized(AuthError):
    pass


def hash_password(password: str, salt: str | None = None) -> tuple[str, str]:
    salt_value = salt or secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac(
        "sha256", password.encode("utf-8"), salt_value.encode("utf-8"), PBKDF2_ITERATIONS
    ).hex()
    return digest, salt_value


def verify_password(password: str, salt: str, expected_hash: str) -> bool:
    actual, _ = hash_password(password, salt)
    return hmac.compare_digest(actual, expected_hash)


@dataclass(frozen=True)
class DemoUser:
    user_id: str
    username: str
    role: str
    display_name: str


class AuthStore:
    """Loads hashed demo users and issues in-memory session tokens."""

    def __init__(self, config: BackendConfig) -> None:
        self.config = config
        self._sessions: dict[str, tuple[DemoUser, float]] = {}
        self._users = self._load_users()

    def _load_users(self) -> dict[str, dict[str, Any]]:
        data = read_json(self.config.auth_file, default={})
        if not isinstance(data, dict) or "users" not in data:
            raise AuthError("auth.json is missing the expected 'users' structure")
        users = data["users"]
        if not isinstance(users, dict):
            raise AuthError("auth.json 'users' must be an object")
        return users

    def login(self, username: str, password: str) -> dict[str, Any]:
        record = self._users.get(username)
        if not isinstance(record, dict):
            raise InvalidCredentials("Invalid username or password")
        salt = record.get("salt", "")
        expected = record.get("password_hash", "")
        if not salt or not expected or not verify_password(password, salt, expected):
            raise InvalidCredentials("Invalid username or password")

        user = DemoUser(
            user_id=str(record["user_id"]),
            username=username,
            role=str(record["role"]),
            display_name=str(record.get("display_name", username)),
        )
        token = secrets.token_urlsafe(24)
        expires_at = time.time() + self.config.session_ttl_seconds
        self._sessions[token] = (user, expires_at)
        return {
            "access_token": token,
            "token_type": "bearer",
            "expires_at": expires_at,
            "user": {
                "user_id": user.user_id,
                "username": user.username,
                "role": user.role,
                "display_name": user.display_name,
            },
            "notice": "Local mock authentication only; not production security.",
        }

    def resolve_token(self, token: str) -> DemoUser:
        entry = self._sessions.get(token)
        if entry is None:
            raise Unauthorized("Unknown or expired session token; please log in")
        user, expires_at = entry
        if time.time() > expires_at:
            self._sessions.pop(token, None)
            raise Unauthorized("Session expired; please log in")
        return user

    def require_roles(self, user: DemoUser, allowed_roles: set[str]) -> None:
        if user.role not in allowed_roles:
            raise Unauthorized(
                f"Role '{user.role}' is not permitted for this operation"
            )


def seed_auth_file(path: Path, password: str) -> None:
    """Write demo hashed credentials (used to generate/seeded auth.json)."""
    demo_users = [
        ("io.karthik", "USR-IO-01", "IO", "Karthik (Mock Investigating Officer)"),
        ("admin.aran", "USR-ADMIN-01", "Admin", "Aran (Mock Administrator)"),
    ]
    users: dict[str, Any] = {}
    for username, user_id, role, display_name in demo_users:
        digest, salt = hash_password(password)
        users[username] = {
            "user_id": user_id,
            "role": role,
            "display_name": display_name,
            "salt": salt,
            "password_hash": digest,
            "hash_algorithm": f"pbkdf2_hmac_sha256_{PBKDF2_ITERATIONS}",
            "demo_only": True,
        }
    payload = {
        "demo_notice": "LOCAL DEMONSTRATION ONLY. Hashed mock credentials; no real accounts.",
        "users": users,
    }
    write_json(path, payload)


if __name__ == "__main__":
    import os
    import sys

    target = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("data/auth.json")
    demo_password = os.environ.get("ARAN_DEMO_PASSWORD")
    if not demo_password:
        raise SystemExit("Set ARAN_DEMO_PASSWORD to seed the mock auth file")
    seed_auth_file(target, demo_password)
    print(f"Seeded hashed mock credentials in {target}")
