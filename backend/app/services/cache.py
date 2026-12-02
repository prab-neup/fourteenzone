"""Tiny optional Redis cache for read-heavy, rarely-changing data (the public service catalogue).

Invalidation uses a namespace version number: writes INCR the version, which makes every previously
cached key unreachable (they expire on their own via TTL). This avoids SCAN/DEL over many keys.

If REDIS_URL is not configured or Redis is down, every call degrades to a cache miss: the cache must
never be the reason a request fails.
"""

import hashlib
import json
import logging
from typing import Any

import redis

from app.core.config import settings

logger = logging.getLogger(__name__)


class NamespacedCache:
    def __init__(self, url: str | None, namespace: str, ttl_seconds: int) -> None:
        self._namespace = namespace
        self._ttl = ttl_seconds
        self._client: redis.Redis | None = None
        if url:
            self._client = redis.Redis.from_url(
                url, decode_responses=True, socket_timeout=0.5, socket_connect_timeout=0.5
            )

    @property
    def enabled(self) -> bool:
        return self._client is not None

    def _version(self) -> str:
        assert self._client is not None
        return self._client.get(f"{self._namespace}:version") or "0"

    def _key(self, params: dict[str, Any]) -> str:
        digest = hashlib.sha256(json.dumps(params, sort_keys=True, default=str).encode()).hexdigest()[:32]
        return f"{self._namespace}:v{self._version()}:{digest}"

    def get(self, params: dict[str, Any]) -> Any | None:
        if not self._client:
            return None
        try:
            raw = self._client.get(self._key(params))
            return json.loads(raw) if raw else None
        except redis.RedisError as exc:
            logger.warning("Cache read failed (%s): %s", self._namespace, exc)
            return None

    def set(self, params: dict[str, Any], value: Any) -> None:
        if not self._client:
            return
        try:
            self._client.set(self._key(params), json.dumps(value, default=str), ex=self._ttl)
        except redis.RedisError as exc:
            logger.warning("Cache write failed (%s): %s", self._namespace, exc)

    def invalidate(self) -> None:
        if not self._client:
            return
        try:
            self._client.incr(f"{self._namespace}:version")
        except redis.RedisError as exc:
            logger.warning("Cache invalidation failed (%s): %s", self._namespace, exc)


service_cache = NamespacedCache(settings.REDIS_URL, "services", settings.SERVICE_CACHE_TTL_SECONDS)
