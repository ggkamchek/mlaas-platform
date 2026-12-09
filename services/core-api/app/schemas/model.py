from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict

from automl_shared.enums import TaskType
from automl_shared.schemas import ModelInputSchema, ModelMetrics


class ModelResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    training_job_id: UUID
    name: str
    algorithm_name: str
    task_type: TaskType
    metrics: ModelMetrics
    input_schema: ModelInputSchema
    is_active: bool
    onnx_size_bytes: int
    created_at: datetime
