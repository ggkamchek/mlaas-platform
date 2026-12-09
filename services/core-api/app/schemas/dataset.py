from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict

from automl_shared.schemas import DatasetSchemaMetadata


class DatasetResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    original_filename: str
    file_size_bytes: int
    row_count: int
    column_count: int
    schema_metadata: DatasetSchemaMetadata
    created_at: datetime
