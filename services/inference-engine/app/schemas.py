from uuid import UUID

from pydantic import BaseModel

from automl_shared.enums import TaskType


class PredictionResponse(BaseModel):
    model_id: UUID
    task_type: TaskType
    prediction: str | float
    probabilities: dict[str, float] | None = None
