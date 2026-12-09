import json
import uuid

import asyncpg

from app.config import settings

_pool: asyncpg.Pool | None = None


async def init_pool() -> None:
    global _pool
    _pool = await asyncpg.create_pool(dsn=settings.database_dsn, min_size=1, max_size=10)


async def close_pool() -> None:
    global _pool
    if _pool is not None:
        await _pool.close()
        _pool = None


def pool() -> asyncpg.Pool:
    if _pool is None:
        raise RuntimeError("Database pool is not initialized")
    return _pool


async def fetch_api_key(key_hash: str):
    async with pool().acquire() as conn:
        row = await conn.fetchrow(
            "SELECT user_id, expires_at, is_active FROM api_keys WHERE key_hash = $1",
            key_hash,
        )
    return dict(row) if row else None


async def touch_api_key(key_hash: str) -> None:
    async with pool().acquire() as conn:
        await conn.execute(
            "UPDATE api_keys SET last_used_at = now() WHERE key_hash = $1",
            key_hash,
        )


async def fetch_model(model_id: uuid.UUID):
    async with pool().acquire() as conn:
        row = await conn.fetchrow(
            """
            SELECT id, user_id, task_type, input_schema, s3_bucket,
                   onnx_s3_key, is_active
            FROM ml_models WHERE id = $1
            """,
            model_id,
        )
    if row is None:
        return None
    data = dict(row)
    schema = data.get("input_schema")
    if isinstance(schema, str):
        data["input_schema"] = json.loads(schema)
    return data
