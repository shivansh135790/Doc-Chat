from __future__ import annotations

import threading
import time
from dataclasses import dataclass
from typing import Any

from app.config import get_settings


@dataclass
class CacheEntry:
    value: Any
    expires_at: float


class QueryCache:
    """Thread-safe per-user TTL cache for repeated Q&A queries."""

    def __init__(self, ttl_seconds: int | None = None) -> None:
        self._ttl = ttl_seconds if ttl_seconds is not None else get_settings().cache_ttl_seconds
        self._store: dict[tuple[int, str, int | None], CacheEntry] = {}
        self._lock = threading.Lock()

    @staticmethod
    def _normalize(question: str) -> str:
        return " ".join(question.strip().lower().split())

    def get(self, user_id: int, question: str, document_id: int | None = None) -> Any | None:
        key = (user_id, self._normalize(question), document_id)
        now = time.monotonic()
        with self._lock:
            entry = self._store.get(key)
            if entry is None:
                return None
            if entry.expires_at <= now:
                del self._store[key]
                return None
            return entry.value

    def set(
        self,
        user_id: int,
        question: str,
        value: Any,
        document_id: int | None = None,
        ttl_seconds: int | None = None,
    ) -> None:
        ttl = ttl_seconds if ttl_seconds is not None else self._ttl
        if ttl <= 0:
            return
        key = (user_id, self._normalize(question), document_id)
        with self._lock:
            self._store[key] = CacheEntry(value=value, expires_at=time.monotonic() + ttl)

    def invalidate_user(self, user_id: int) -> None:
        with self._lock:
            keys_to_delete = [k for k in self._store if k[0] == user_id]
            for key in keys_to_delete:
                del self._store[key]

    def clear(self) -> None:
        with self._lock:
            self._store.clear()


query_cache = QueryCache()
