import hashlib
import time
from datetime import datetime, timezone

from fastapi import Header, HTTPException, status

from app import db
from app.cache import CachedKey, TTLCache
from app.config import settings

key_cache = TTLCache(max_size=2048)


async def require_api_key(
    authorization: str | None = Header(default=None),
) -> CachedKey:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing bearer API key",
            headers={"WWW-Authenticate": "Bearer"},
        )

    token = authorization.split(" ", 1)[1].strip()
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing bearer API key",
            headers={"WWW-Authenticate": "Bearer"},
        )

    key_hash = hashlib.sha256(token.encode("utf-8")).hexdigest()

    cached = await key_cache.get(key_hash)
    if cached is not None:
        return cached

    row = await db.fetch_api_key(key_hash)
    if row is None or not row["is_active"]:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid API key",
        )

    expires_at = row["expires_at"]
    if expires_at is not None and expires_at <= datetime.now(timezone.utc):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="API key expired",
        )

    item = CachedKey(
        user_id=str(row["user_id"]),
        expires_at=time.monotonic() + settings.API_KEY_CACHE_TTL_SEC,
    )
    await key_cache.set(key_hash, item)

    try:
        await db.touch_api_key(key_hash)
    except Exception:  # noqa: BLE001 - best-effort usage tracking
        pass

    return item
