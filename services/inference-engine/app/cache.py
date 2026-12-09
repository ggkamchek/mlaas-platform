import asyncio
import time
from collections import OrderedDict
from dataclasses import dataclass


@dataclass
class CachedKey:
    user_id: str
    expires_at: float  # monotonic deadline for the cache entry


@dataclass
class CachedModel:
    session: object
    task_type: str
    input_schema: dict
    user_id: str
    expires_at: float


class TTLCache:
    """Bounded LRU cache with per-entry monotonic expiry."""

    def __init__(self, max_size: int):
        self._max = max_size
        self._data: OrderedDict = OrderedDict()
        self._lock = asyncio.Lock()

    async def get(self, key):
        async with self._lock:
            item = self._data.get(key)
            if item is None:
                return None
            if item.expires_at <= time.monotonic():
                self._data.pop(key, None)
                return None
            self._data.move_to_end(key)
            return item

    async def set(self, key, item) -> None:
        async with self._lock:
            self._data[key] = item
            self._data.move_to_end(key)
            while len(self._data) > self._max:
                self._data.popitem(last=False)

    async def pop(self, key) -> None:
        async with self._lock:
            self._data.pop(key, None)
