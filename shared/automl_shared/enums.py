from enum import StrEnum


class TaskType(StrEnum):
    CLASSIFICATION = "classification"
    REGRESSION = "regression"


class JobStatus(StrEnum):
    PENDING = "PENDING"
    RUNNING = "RUNNING"
    COMPLETED = "COMPLETED"
    FAILED = "FAILED"


class ColumnDtype(StrEnum):
    NUMERIC = "numeric"
    CATEGORICAL = "categorical"
    BOOLEAN = "boolean"
    DATETIME = "datetime"
    UNSUPPORTED = "unsupported"


class FeatureType(StrEnum):
    FLOAT = "float"
    INT = "int"
    STRING = "string"
    BOOL = "bool"


class FeatureEncoding(StrEnum):
    ORDINAL = "ordinal"
    ONEHOT = "onehot"