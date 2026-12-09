import csv
import io

import pandas as pd
from charset_normalizer import from_bytes

from automl_shared.enums import ColumnDtype
from automl_shared.schemas import ColumnMetadata, DatasetSchemaMetadata

_DELIMITERS = [",", ";", "\t", "|"]
_SAMPLE_VALUES = 5
_BOOL_TOKENS = {"true", "false", "yes", "no"}


class CsvProfilingError(ValueError):
    """Raised when an uploaded CSV cannot be profiled."""


def detect_encoding(raw: bytes) -> str:
    result = from_bytes(raw).best()
    return result.encoding if result and result.encoding else "utf-8"


def detect_delimiter(sample: str) -> str:
    try:
        return csv.Sniffer().sniff(sample, delimiters="".join(_DELIMITERS)).delimiter
    except csv.Error:
        lines = sample.splitlines()
        first_line = lines[0] if lines else ""
        counts = {d: first_line.count(d) for d in _DELIMITERS}
        best = max(counts, key=counts.get)
        return best if counts[best] > 0 else ","


def _infer_dtype(series: pd.Series) -> ColumnDtype:
    non_null = series.dropna()
    if non_null.empty:
        return ColumnDtype.CATEGORICAL

    lowered = non_null.astype(str).str.strip().str.lower()
    if set(lowered.unique()).issubset(_BOOL_TOKENS):
        return ColumnDtype.BOOLEAN

    if pd.to_numeric(non_null, errors="coerce").notna().all():
        return ColumnDtype.NUMERIC

    try:
        parsed = pd.to_datetime(non_null, errors="coerce", utc=True, format="mixed")
    except (ValueError, TypeError):
        parsed = None
    if parsed is not None and parsed.notna().all():
        return ColumnDtype.DATETIME

    return ColumnDtype.CATEGORICAL


def profile_csv(raw: bytes) -> tuple[DatasetSchemaMetadata, int, int]:
    """Detect encoding/delimiter, infer column types and build the schema contract.

    Returns (metadata, row_count, column_count).
    """
    if not raw:
        raise CsvProfilingError("Uploaded file is empty")

    encoding = detect_encoding(raw)
    try:
        text = raw.decode(encoding, errors="replace")
    except LookupError:
        encoding = "utf-8"
        text = raw.decode(encoding, errors="replace")
    text = text.lstrip("\ufeff")

    if not text.strip():
        raise CsvProfilingError("File contains no data")

    delimiter = detect_delimiter(text[:65536])

    try:
        df = pd.read_csv(
            io.StringIO(text),
            sep=delimiter,
            dtype=str,
            keep_default_na=True,
            on_bad_lines="skip",
        )
    except Exception as exc:  # pandas raises several parser error types
        raise CsvProfilingError(f"Failed to parse CSV: {exc}") from exc

    if df.shape[1] == 0:
        raise CsvProfilingError("CSV has no columns")
    if df.shape[0] == 0:
        raise CsvProfilingError("CSV has no data rows")

    columns: list[ColumnMetadata] = []
    for column in df.columns:
        series = df[column]
        non_null = series.dropna()
        null_count = int(series.isna().sum())
        sample_values = [
            str(value) for value in non_null.drop_duplicates().head(_SAMPLE_VALUES)
        ]
        columns.append(
            ColumnMetadata(
                name=str(column),
                dtype=_infer_dtype(series),
                nullable=null_count > 0,
                null_count=null_count,
                unique_count=int(non_null.nunique()),
                sample_values=sample_values,
            )
        )

    metadata = DatasetSchemaMetadata(
        delimiter=delimiter,
        encoding=encoding,
        columns=columns,
    )
    return metadata, int(df.shape[0]), int(df.shape[1])
