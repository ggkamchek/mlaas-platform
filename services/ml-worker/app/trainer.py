"""Training pipeline: PyCaret AutoML -> preprocessing contract -> ONNX estimator.

IMPORTANT: ``onnx`` is imported before ``xgboost``/``lightgbm`` on purpose. On
Windows, xgboost loads an OpenMP runtime that shadows onnx's protobuf DLL and
breaks ``onnx_cpp2py_export`` import. Loading onnx first avoids the clash.
"""

import io
import math
import warnings

import onnx  # noqa: F401  (must precede xgboost/lightgbm)
import onnxruntime as ort
import skl2onnx  # noqa: F401
import onnxmltools  # noqa: F401

import numpy as np
import pandas as pd
from lightgbm import LGBMClassifier, LGBMRegressor
from onnxmltools import convert_lightgbm, convert_xgboost
from skl2onnx import convert_sklearn
from skl2onnx.common.data_types import FloatTensorType
from sklearn.compose import ColumnTransformer
from sklearn.preprocessing import OneHotEncoder, OrdinalEncoder
from xgboost import XGBClassifier, XGBRegressor

from automl_shared.enums import FeatureEncoding, FeatureType, TaskType
from automl_shared.preprocess import build_feature_vector, feature_vector_size
from automl_shared.schemas import (
    FeatureContract,
    ModelInputSchema,
    TrainJobPayload,
    TrainingConfig,
)

warnings.filterwarnings("ignore")

PARITY_TOLERANCE = 1e-3


class TrainingError(RuntimeError):
    pass


def _is_nan(value) -> bool:
    return isinstance(value, float) and math.isnan(value)


def _normalize_model(model):
    if isinstance(model, list):
        if not model:
            raise TrainingError("PyCaret returned no trained models")
        model = model[0]
    if hasattr(model, "steps") and len(model.steps) > 0:
        model = model.steps[-1][1]
    return model





def _compare(compare_models, include, config: TrainingConfig):
    kwargs = dict(include=include, n_select=1, verbose=False)
    if config.sort_metric:
        kwargs["sort"] = config.sort_metric
    try:
        return compare_models(budget_time=config.time_budget_sec, **kwargs)
    except TypeError:
        return compare_models(**kwargs)


def _setup_and_compare(
    df: pd.DataFrame, task_type: TaskType, target: str, config: TrainingConfig
):
    if task_type == TaskType.CLASSIFICATION:
        from pycaret.classification import compare_models, get_config, models, pull, setup
    else:
        from pycaret.regression import compare_models, get_config, models, pull, setup

    setup(
        df,
        target=target,
        session_id=42,
        fold=config.cv_folds,
        verbose=False,
        html=False,
        log_experiment=False,
        use_gpu=False,
    )

    available = set(models().index)
    include = [m for m in config.allowed_models if m in available] or None

    best = _compare(compare_models, include, config)
    comparison = pull()
    pipeline = get_config("pipeline")
    x_train = get_config("X_train")
    x_train_transformed = get_config("X_train_transformed")
    return best, comparison, pipeline, x_train, x_train_transformed


def _build_preprocessing(pipeline, x_train: pd.DataFrame):
    steps = dict(pipeline.steps)
    num_step = steps["numerical_imputer"]
    cat_step = steps["categorical_imputer"]
    num_cols = list(num_step.include or [])
    cat_cols = list(cat_step.include or [])
    num_imp = num_step.transformer
    cat_imp = cat_step.transformer

    ord_step = steps.get("ordinal_encoding")
    oh_step = steps.get("onehot_encoding")
    ordinal_cols = list(ord_step.include or []) if ord_step else []
    onehot_cols = list(oh_step.include or []) if oh_step else []
    ord_map = (
        {m["col"]: m["mapping"] for m in ord_step.transformer.mapping}
        if ord_step
        else {}
    )
    oh_map = (
        {m["col"]: m["mapping"] for m in oh_step.transformer.mapping}
        if oh_step
        else {}
    )

    x_imp = x_train.copy()
    for i, col in enumerate(num_cols):
        x_imp[col] = x_imp[col].fillna(num_imp.statistics_[i])
    for i, col in enumerate(cat_cols):
        x_imp[col] = x_imp[col].fillna(cat_imp.statistics_[i])

    num_default = {c: float(num_imp.statistics_[i]) for i, c in enumerate(num_cols)}
    cat_default = {c: cat_imp.statistics_[i] for i, c in enumerate(cat_cols)}

    features: list[FeatureContract] = []
    transformers = []

    for col in x_train.columns:
        name = str(col)
        if col in num_cols:
            is_int = pd.api.types.is_integer_dtype(x_train[col])
            default = num_default.get(col, 0.0)
            if default is None or _is_nan(default):
                default = 0.0
            features.append(
                FeatureContract(
                    name=name,
                    type=FeatureType.INT if is_int else FeatureType.FLOAT,
                    default=default,
                )
            )
            transformers.append((f"num_{name}", "passthrough", [col]))
        elif col in onehot_cols:
            categories = [str(cn)[len(name) + 1 :] for cn in oh_map[col].columns]
            default = cat_default.get(col, "")
            default = "" if default is None or _is_nan(default) else str(default)
            features.append(
                FeatureContract(
                    name=name,
                    type=FeatureType.STRING,
                    default=default,
                    encoding=FeatureEncoding.ONEHOT,
                    categories=categories,
                )
            )
            transformers.append(
                (
                    f"oh_{name}",
                    OneHotEncoder(
                        categories=[categories],
                        handle_unknown="ignore",
                        sparse_output=False,
                    ),
                    [col],
                )
            )
        elif col in ordinal_cols:
            mapping = ord_map[col]
            categories = [
                str(k)
                for k, v in sorted(mapping.items(), key=lambda kv: kv[1])
                if not _is_nan(k)
            ]
            default = cat_default.get(col, "")
            default = "" if default is None or _is_nan(default) else str(default)
            features.append(
                FeatureContract(
                    name=name,
                    type=FeatureType.STRING,
                    default=default,
                    encoding=FeatureEncoding.ORDINAL,
                    categories=categories,
                )
            )
            transformers.append(
                (
                    f"ord_{name}",
                    OrdinalEncoder(
                        categories=[categories],
                        handle_unknown="use_encoded_value",
                        unknown_value=-1,
                    ),
                    [col],
                )
            )
        else:
            features.append(
                FeatureContract(name=name, type=FeatureType.FLOAT, default=0.0)
            )
            transformers.append((f"num_{name}", "passthrough", [col]))

    transformer = ColumnTransformer(transformers, remainder="drop")
    transformer.fit(x_imp)
    return features, transformer, x_imp


def _convert_estimator(estimator, n_features: int, task_type: TaskType):
    initial_types = [("input", FloatTensorType([None, n_features]))]

    if isinstance(estimator, (XGBClassifier, XGBRegressor)):
        booster = estimator.get_booster()
        booster.feature_names = None
        return convert_xgboost(booster, initial_types=initial_types)

    if isinstance(estimator, (LGBMClassifier, LGBMRegressor)):
        try:
            options = {"zipmap": False} if task_type == TaskType.CLASSIFICATION else None
            return convert_sklearn(
                estimator, initial_types=initial_types, options=options
            )
        except Exception:
            return convert_lightgbm(estimator.booster_, initial_types=initial_types)

    if task_type == TaskType.CLASSIFICATION:
        return convert_sklearn(
            estimator, initial_types=initial_types, options={"zipmap": False}
        )
    return convert_sklearn(estimator, initial_types=initial_types)


def _run_onnx(onnx_model, matrix: np.ndarray):
    session = ort.InferenceSession(
        onnx_model.SerializeToString(), providers=["CPUExecutionProvider"]
    )
    return session.run(None, {"input": matrix})


def _extract_proba(outputs, n_rows: int) -> np.ndarray:
    for output in outputs:
        array = np.asarray(output)
        if array.ndim == 2 and array.shape[0] == n_rows:
            return array
    for output in outputs:
        if isinstance(output, list) and len(output) == n_rows and isinstance(output[0], dict):
            keys = sorted(output[0].keys())
            return np.array([[row[k] for k in keys] for row in output])
    raise TrainingError("Could not extract probabilities from ONNX output")


def _extract_prediction(outputs, n_rows: int) -> np.ndarray:
    for output in outputs:
        array = np.asarray(output).reshape(-1)
        if array.shape[0] == n_rows:
            return array
    raise TrainingError("Could not extract predictions from ONNX output")


def _build_metrics(comparison, task_type: TaskType, config: TrainingConfig) -> dict:
    scores: dict[str, float] = {}
    if comparison is not None and len(comparison) > 0:
        row = comparison.iloc[0]
        for key, value in row.items():
            try:
                number = float(value)
            except (TypeError, ValueError):
                continue
            if not math.isnan(number):
                scores[str(key)] = number

    primary = config.sort_metric
    if not primary:
        primary = "Accuracy" if task_type == TaskType.CLASSIFICATION else "R2"
    if primary not in scores and scores:
        primary = next(iter(scores))
    return {"primary_metric": primary, "scores": scores}


HIGH_CARDINALITY_RATIO = 0.5
HIGH_CARDINALITY_ABS = 50


def _drop_high_cardinality(
    df: pd.DataFrame, features: list[str]
) -> tuple[list[str], list[str]]:
    """Drop identifier-like categorical features before setup().

    PyCaret routes categorical columns that are neither binary (ordinal) nor
    low-cardinality (one-hot) into target encoding, which cannot be exported to
    ONNX and leaks the target. Identifiers such as ``customer_id`` fall into that
    bucket, so we drop them and keep the remaining feature set exportable.
    """
    kept: list[str] = []
    dropped: list[str] = []
    row_count = max(len(df), 1)
    for column in features:
        series = df[column]
        is_numeric = pd.api.types.is_numeric_dtype(series)
        if is_numeric:
            kept.append(column)
            continue
        unique = int(series.nunique(dropna=True))
        if unique > HIGH_CARDINALITY_ABS and unique / row_count > HIGH_CARDINALITY_RATIO:
            dropped.append(column)
        else:
            kept.append(column)
    return kept, dropped


def _resolve_classes(pipeline, estimator) -> list:
    """Return class labels in estimator index order.

    PyCaret adds a ``label_encoding`` step only for non-numeric targets. When the
    target is already numeric, fall back to the estimator's ``classes_``.
    """
    steps = dict(pipeline.steps)
    encoder = steps.get("label_encoding")
    if encoder is not None:
        return list(encoder.transformer.classes_)
    classes = getattr(estimator, "classes_", None)
    if classes is None:
        raise TrainingError("Unable to resolve classification class labels")
    return list(classes)


def _read_csv(raw: bytes) -> pd.DataFrame:
    for encoding in ("utf-8", "latin-1"):
        try:
            return pd.read_csv(
                io.BytesIO(raw),
                sep=None,
                engine="python",
                encoding=encoding,
            )
        except UnicodeDecodeError:
            continue
    raise TrainingError("Unable to decode dataset as CSV")


def train_and_export(raw_csv: bytes, payload: TrainJobPayload) -> dict:
    task_type = payload.task_type
    config = payload.training_config
    target = payload.target_column

    df = _read_csv(raw_csv)
    if target not in df.columns:
        raise TrainingError(f"Target column '{target}' not found in dataset")

    df = df[df[target].notna()].copy()
    if df.empty:
        raise TrainingError("Dataset has no rows with a non-null target")

    if config.feature_columns:
        features = [c for c in config.feature_columns if c in df.columns and c != target]
    else:
        features = [c for c in df.columns if c != target]

    supported = []
    for column in features:
        dtype = df[column].dtype
        if pd.api.types.is_datetime64_any_dtype(dtype):
            continue
        supported.append(column)
    features = supported

    features, dropped = _drop_high_cardinality(df, features)
    if not features:
        raise TrainingError(
            "No usable feature columns found after dropping identifier-like "
            f"columns: {dropped}"
        )

    if task_type == TaskType.REGRESSION:
        df[target] = pd.to_numeric(df[target], errors="raise")

    model_df = df[[*features, target]].copy()

    best, comparison, pipeline, x_train, x_train_transformed = _setup_and_compare(
        model_df, task_type, target, config
    )
    estimator = _normalize_model(best)

    feature_contracts, transformer, x_imp = _build_preprocessing(pipeline, x_train)
    matrix = transformer.transform(x_imp).astype(np.float32)

    expected = np.asarray(x_train_transformed, dtype=np.float64)
    if expected.shape != matrix.shape or not np.allclose(
        expected, matrix, atol=1e-6, equal_nan=True
    ):
        raise TrainingError(
            "Reconstructed preprocessing does not match PyCaret transformed data"
        )

    if feature_vector_size(feature_contracts) != matrix.shape[1]:
        raise TrainingError("Feature contract size mismatch")

    # Validate the shared, dependency-free preprocessing used at inference time.
    for row_index in range(min(len(x_imp), 25)):
        values = x_imp.iloc[row_index].to_dict()
        vector = build_feature_vector(feature_contracts, values)
        if not np.allclose(
            np.asarray(vector, dtype=np.float32), matrix[row_index], atol=1e-5
        ):
            raise TrainingError(
                "Shared feature preprocessing diverges from training preprocessing"
            )

    onnx_model = _convert_estimator(estimator, matrix.shape[1], task_type)
    outputs = _run_onnx(onnx_model, matrix)

    if task_type == TaskType.CLASSIFICATION:
        estimator_proba = estimator.predict_proba(matrix)
        onnx_proba = _extract_proba(outputs, len(matrix))
        if onnx_proba.shape != estimator_proba.shape or not np.allclose(
            onnx_proba, estimator_proba, atol=PARITY_TOLERANCE
        ):
            raise TrainingError(
                "ONNX Runtime predictions diverge from PyCaret/trained model"
            )
        classes = _resolve_classes(pipeline, estimator)
        class_labels = {str(i): str(c) for i, c in enumerate(classes)}
    else:
        estimator_pred = np.asarray(estimator.predict(matrix)).reshape(-1)
        onnx_pred = _extract_prediction(outputs, len(matrix))
        if not np.allclose(onnx_pred, estimator_pred, atol=PARITY_TOLERANCE):
            raise TrainingError(
                "ONNX Runtime predictions diverge from PyCaret/trained model"
            )
        class_labels = None

    input_schema = ModelInputSchema(
        features=feature_contracts,
        target_column=target,
        class_labels=class_labels,
    ).model_dump(mode="json")

    return {
        "onnx_bytes": onnx_model.SerializeToString(),
        "input_schema": input_schema,
        "metrics": _build_metrics(comparison, task_type, config),
        "algorithm_name": type(estimator).__name__,
        "task_type": task_type.value,
        "target_column": target,
    }
