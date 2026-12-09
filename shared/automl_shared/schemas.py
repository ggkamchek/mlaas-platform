from typing import Any
from uuid import UUID
from pydantic import BaseModel, Field

from automl_shared.enums import ColumnDtype, FeatureEncoding, FeatureType, TaskType


# 1. Контракт для datasets.schema_metadata
class ColumnMetadata(BaseModel):
    name: str
    dtype: ColumnDtype
    nullable: bool
    null_count: int = Field(ge=0)
    unique_count: int = Field(ge=0)
    sample_values: list[Any] = Field(default_factory=list)


class DatasetSchemaMetadata(BaseModel):
    delimiter: str = ","
    encoding: str = "utf-8"
    columns: list[ColumnMetadata]


# 2. Контракт для training_jobs.training_config
class TrainingConfig(BaseModel):
    feature_columns: list[str] | None = None
    cv_folds: int = Field(default=5, ge=2, le=10)
    sort_metric: str | None = None
    time_budget_sec: int = Field(default=300, ge=30, le=3600)
    allowed_models: list[str] = Field(
        default_factory=lambda: ["lr", "rf", "lightgbm", "xgboost"]
    )


# 3. Контракт для ml_models.input_schema (мост между ML-Worker и Inference Engine)
class FeatureContract(BaseModel):
    name: str
    type: FeatureType
    required: bool = True
    default: Any = None
    # Categorical preprocessing contract (applied by the Inference Engine before
    # feeding the ONNX estimator). Ordinal -> one value; onehot -> N values in
    # the given category order. None for numeric/bool features.
    encoding: FeatureEncoding | None = None
    categories: list[str] | None = None


class ModelInputSchema(BaseModel):
    features: list[FeatureContract]
    target_column: str
    class_labels: dict[str, str] | None = None


# 4. Контракт для ml_models.metrics
class ModelMetrics(BaseModel):
    primary_metric: str
    scores: dict[str, float]


# 5. Контракт задачи для очереди Celery (Core API -> Redis -> ML-Worker)
class TrainJobPayload(BaseModel):
    job_id: UUID
    user_id: UUID
    dataset_id: UUID
    s3_bucket: str
    s3_key: str
    task_type: TaskType
    target_column: str
    training_config: TrainingConfig