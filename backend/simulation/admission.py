"""
One thing at a time: a run, a replay or an injection, never two of them.

Admission is reserved synchronously, before a background task is scheduled,
which closes the race between checking that nothing is running and starting
something.
"""

from __future__ import annotations

import threading
import uuid

KINDS = frozenset({"simulation", "replay", "god_view"})


class OneAtATime:
    """The single slot for anything that changes shared state."""

    def __init__(self) -> None:
        self.is_running = False
        self._operation_lock = threading.Lock()
        self._active_operation: tuple[str, str] | None = None

    @property
    def active_operation(self) -> str | None:
        """The admitted shared-state operation kind, if any."""
        with self._operation_lock:
            return self._active_operation[1] if self._active_operation else None

    def try_reserve_operation(self, kind: str) -> str | None:
        """Take the slot and return a token for it, or None when it is taken."""
        if kind not in KINDS:
            raise ValueError(f"Unknown operation kind: {kind}")
        with self._operation_lock:
            if self._active_operation is not None or self.is_running:
                return None
            token = uuid.uuid4().hex
            self._active_operation = (token, kind)
            if kind == "simulation":
                self.is_running = True
            return token

    def release_operation(self, token: str) -> None:
        """Release a matching reservation; stale/double releases are harmless."""
        with self._operation_lock:
            if self._active_operation is None or self._active_operation[0] != token:
                return
            _, kind = self._active_operation
            self._active_operation = None
            if kind == "simulation":
                self.is_running = False

    def _claim(self, kind: str, token: str | None) -> str:
        """The caller's reservation if it brought one, else a fresh one."""
        if token is None:
            token = self.try_reserve_operation(kind)
            if token is None:
                raise RuntimeError("Another simulation, replay, or injection is already running")
            return token
        with self._operation_lock:
            if self._active_operation != (token, kind):
                raise RuntimeError(f"The {kind} operation reservation is missing or stale")
        return token
