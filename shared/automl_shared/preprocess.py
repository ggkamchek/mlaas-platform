"""Deterministic, dependency-free feature preprocessing shared by the ML worker
and the Inference Engine.

The ONNX artifact holds the trained estimator and expects a single float vector.
The contract describing how to build that vector from a JSON payload lives in
``ModelInputSchema`` (per-feature type, default, encoding and category order).
Both services build the vector with the same function so preprocessing cannot
drift between training and inference.
"""

from typing import Any, Mapping

from automl_shared.enums import FeatureEncoding, FeatureType
from automl_shared.schemas import FeatureContract

_TRUE_TOKENS = {"1", "true", "yes", "t", "y"}


def _is_missing(value: Any) -> bool:
    if value is None:
        return True
    if isinstance(value, str) and value.strip() == "":
        return True
    if isinstance(value, float) and value != value:  # NaN
        return True
    return False


def _as_bool(value: Any) -> float:
    if isinstance(value, bool):
        return 1.0 if value else 0.0
    return 1.0 if str(value).strip().lower() in _TRUE_TOKENS else 0.0


def build_feature_vector(
    features: list[FeatureContract], values: Mapping[str, Any]
) -> list[float]:
    vector: list[float] = []
    for feature in features:
        raw = values.get(feature.name)
        if _is_missing(raw):
            raw = feature.default

        if feature.type in (FeatureType.FLOAT, FeatureType.INT):
            try:
                vector.append(float(raw) if not _is_missing(raw) else 0.0)
            except (TypeError, ValueError):
                vector.append(0.0)
        elif feature.type == FeatureType.BOOL:
            vector.append(_as_bool(raw))
        else:  # STRING / categorical
            value = "" if _is_missing(raw) else str(raw)
            categories = feature.categories or []
            if feature.encoding == FeatureEncoding.ONEHOT:
                vector.extend(1.0 if value == c else 0.0 for c in categories)
            elif feature.encoding == FeatureEncoding.ORDINAL:
                try:
                    vector.append(float(categories.index(value)))
                except ValueError:
                    vector.append(-1.0)
            else:
                vector.append(0.0)
    return vector


def feature_vector_size(features: list[FeatureContract]) -> int:
    size = 0
    for feature in features:
        if (
            feature.type == FeatureType.STRING
            and feature.encoding == FeatureEncoding.ONEHOT
        ):
            size += len(feature.categories or [])
        else:
            size += 1
    return size
