import asyncio
import time
from uuid import UUID

import numpy as np
import onnxruntime as ort
from fastapi import HTTPException, status
from starlette.concurrency import run_in_threadpool

from app import db, storage
from app.cache import CachedModel, TTLCache
from app.config import settings
from automl_shared.enums import FeatureType
from automl_shared.preprocess import build_feature_vector, feature_vector_size
from automl_shared.schemas import ModelInputSchema

model_cache = TTLCache(max_size=settings.MODEL_CACHE_MAX)
_load_locks: dict[str, asyncio.Lock] = {}


def _lock_for(model_key: str) -> asyncio.Lock:
    lock = _load_locks.get(model_key)
    if lock is None:
        lock = asyncio.Lock()
        _load_locks[model_key] = lock
    return lock


async def _load_model(model_id: UUID, user_id: str) -> CachedModel:
    row = await db.fetch_model(model_id)
    if row is None or not row["is_active"] or str(row["user_id"]) != user_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Model not found"
        )

    onnx_bytes = await run_in_threadpool(
        storage.download_bytes, row["s3_bucket"], row["onnx_s3_key"]
    )
    session = ort.InferenceSession(
        onnx_bytes, providers=["CPUExecutionProvider"]
    )
    return CachedModel(
        session=session,
        task_type=row["task_type"],
        input_schema=row["input_schema"],
        user_id=user_id,
        expires_at=time.monotonic() + settings.MODEL_CACHE_TTL_SEC,
    )


async def get_model(model_id: UUID, user_id: str) -> CachedModel:
    model_key = str(model_id)
    cached = await model_cache.get(model_key)
    if cached is not None:
        if cached.user_id != user_id:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Model not found"
            )
        return cached

    async with _lock_for(model_key):
        cached = await model_cache.get(model_key)
        if cached is not None:
            if cached.user_id != user_id:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND, detail="Model not found"
                )
            return cached
        item = await _load_model(model_id, user_id)
        await model_cache.set(model_key, item)
        return item


def _validate_input(schema: ModelInputSchema, values: dict) -> list[float]:
    for feature in schema.features:
        if feature.name in values and values[feature.name] is not None:
            if feature.type in (FeatureType.FLOAT, FeatureType.INT):
                try:
                    float(values[feature.name])
                except (TypeError, ValueError):
                    raise HTTPException(
                        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                        detail=f"Feature '{feature.name}' must be numeric",
                    )
        elif feature.required and feature.default is None:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Missing required feature '{feature.name}'",
            )
    return build_feature_vector(schema.features, values)


def _extract_classification(outputs) -> np.ndarray:
    for output in outputs:
        array = np.asarray(output)
        if array.ndim == 2 and array.shape[0] == 1:
            return array[0]
    for output in outputs:
        if isinstance(output, list) and len(output) == 1 and isinstance(output[0], dict):
            keys = sorted(output[0].keys())
            return np.array([output[0][k] for k in keys])
    raise HTTPException(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        detail="Unexpected ONNX output format",
    )


def _extract_regression(outputs) -> float:
    for output in outputs:
        array = np.asarray(output).reshape(-1)
        if array.shape[0] == 1:
            return float(array[0])
    raise HTTPException(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        detail="Unexpected ONNX output format",
    )


async def predict(
    model_id: UUID, user_id: str, body: dict
) -> tuple[str | float, dict[str, float] | None, str]:
    model = await get_model(model_id, user_id)
    schema = ModelInputSchema.model_validate(model.input_schema)

    values = body
    if (
        "features" in body
        and isinstance(body["features"], dict)
        and all(feature.name != "features" for feature in schema.features)
    ):
        values = body["features"]

    vector = _validate_input(schema, values)
    if len(vector) != feature_vector_size(schema.features):
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Feature vector size mismatch",
        )

    matrix = np.asarray(vector, dtype=np.float32).reshape(1, -1)
    input_name = model.session.get_inputs()[0].name
    outputs = await run_in_threadpool(
        model.session.run, None, {input_name: matrix}
    )

    if model.task_type == "classification":
        probabilities_array = _extract_classification(outputs)
        labels = schema.class_labels or {}
        index = int(probabilities_array.argmax())
        label = labels.get(str(index), str(index))
        probabilities = {
            labels.get(str(i), str(i)): float(probabilities_array[i])
            for i in range(len(probabilities_array))
        }
        return label, probabilities, model.task_type

    return _extract_regression(outputs), None, model.task_type
