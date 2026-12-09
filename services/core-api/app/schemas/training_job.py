from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from automl_shared.enums import JobStatus, TaskType
from automl_shared.schemas import TrainingConfig


class TrainingJobCreate(BaseModel):
    dataset_id: UUID
    task_type: TaskType
    target_column: str = Field(min_length=1, max_length=255)
    training_config: TrainingConfig = Field(default_factory=TrainingConfig)


class TrainingJobResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    dataset_id: UUID | None
    task_type: TaskType
    target_column: str
    status: JobStatus
    training_config: TrainingConfig
    celery_task_id: str | None
    error_message: str | None
    started_at: datetime | None
    completed_at: datetime | None
    created_at: datetime
