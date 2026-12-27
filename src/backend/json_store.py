"""Safe local JSON persistence with atomic writes.

Callers may only address files under a configured root directory; user input
is never converted into a filesystem path by this module.
"""

from __future__ import annotations

import json
import os
import tempfile
import threading
from pathlib import Path
from typing import Any

from .config import ensure_within

_LOCKS: dict[str, threading.RLock] = {}
_LOCKS_GUARD = threading.Lock()


class JsonStoreError(Exception):
    """Raised when a local JSON file cannot be read or written safely."""


def _lock_for(path: Path) -> threading.RLock:
    key = str(path.resolve())
    with _LOCKS_GUARD:
        if key not in _LOCKS:
            _LOCKS[key] = threading.RLock()
        return _LOCKS[key]


def resolve_data_path(root: Path, path: Path | str) -> Path:
    """Resolve a path strictly within the configured data root."""
    candidate = Path(path)
    if not candidate.is_absolute():
        candidate = root / candidate
    try:
        return ensure_within(root, candidate)
    except ValueError as exc:
        raise JsonStoreError(str(exc)) from exc


def read_json(path: Path, default: Any = None, root: Path | None = None) -> Any:
    """Read JSON safely, returning `default` when absent or invalid."""
    target = resolve_data_path(root, path) if root else path.resolve()
    if not target.is_file():
        return default
    try:
        with target.open("r", encoding="utf-8") as handle:
            return json.load(handle)
    except (OSError, UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise JsonStoreError(f"Could not read JSON file {target.name}: {exc}") from exc


def write_json(path: Path, data: Any, root: Path | None = None) -> Path:
    """Atomically write JSON via a temporary file in the same directory."""
    target = resolve_data_path(root, path) if root else path.resolve()
    target.parent.mkdir(parents=True, exist_ok=True)
    lock = _lock_for(target)
    with lock:
        fd, tmp_name = tempfile.mkstemp(
            prefix=f".{target.name}.", suffix=".tmp", dir=str(target.parent)
        )
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as handle:
                json.dump(data, handle, indent=2, ensure_ascii=False, sort_keys=True)
                handle.flush()
                os.fsync(handle.fileno())
            os.replace(tmp_name, target)
        except (OSError, TypeError, ValueError) as exc:
            try:
                os.unlink(tmp_name)
            except OSError:
                pass
            raise JsonStoreError(f"Could not write JSON file {target.name}: {exc}") from exc
    return target


def append_json_list(path: Path, item: dict[str, Any], root: Path | None = None) -> None:
    """Append an item to a JSON list file using an atomic rewrite."""
    with _lock_for(path.resolve()):
        current = read_json(path, default=[], root=root)
        if not isinstance(current, list):
            raise JsonStoreError(f"Expected a JSON list in {path.name}")
        current.append(item)
        write_json(path, current, root=root)
