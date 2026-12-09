from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from fastapi.concurrency import run_in_threadpool
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.config import settings
from app.db.models import Dataset, User
from app.db.session import get_db
from app.schemas.dataset import DatasetResponse
from app.services.csv_profiler import CsvProfilingError, profile_csv
from app.services.storage import delete_object, upload_bytes

router = APIRouter(prefix="/datasets", tags=["datasets"])

_CHUNK_SIZE = 1024 * 1024


async def _read_limited(file: UploadFile, max_bytes: int) -> bytes:
    chunks: list[bytes] = []
    total = 0
    while chunk := await file.read(_CHUNK_SIZE):
        total += len(chunk)
        if total > max_bytes:
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail=f"File exceeds {settings.MAX_DATASET_SIZE_MB} MB limit",
            )
        chunks.append(chunk)
    return b"".join(chunks)


async def _get_owned_dataset(
    dataset_id: UUID, user_id: UUID, db: AsyncSession
) -> Dataset:
    dataset = await db.scalar(
        select(Dataset).where(Dataset.id == dataset_id, Dataset.user_id == user_id)
    )
    if dataset is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Dataset not found"
        )
    return dataset


@router.post(
    "", response_model=DatasetResponse, status_code=status.HTTP_201_CREATED
)
async def upload_dataset(
    file: UploadFile = File(...),
    name: str | None = Form(default=None),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Dataset:
    if not file.filename or not file.filename.lower().endswith(".csv"):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Only .csv files are supported",
        )

    max_bytes = settings.MAX_DATASET_SIZE_MB * 1024 * 1024
    raw = await _read_limited(file, max_bytes)
    if not raw:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Uploaded file is empty",
        )

    try:
        metadata, row_count, column_count = await run_in_threadpool(
            profile_csv, raw
        )
    except CsvProfilingError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)
        ) from exc

    dataset_id = uuid4()
    s3_key = f"tenants/{current_user.id}/datasets/{dataset_id}/raw.csv"

    try:
        await run_in_threadpool(upload_bytes, s3_key, raw, "text/csv")
    except Exception as exc:  # storage/network failure
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Storage upload failed: {exc}",
        ) from exc

    dataset = Dataset(
        id=dataset_id,
        user_id=current_user.id,
        name=(name or file.filename.rsplit(".", 1)[0])[:255],
        original_filename=file.filename[:255],
        s3_bucket=settings.MINIO_BUCKET_NAME,
        s3_key=s3_key,
        file_size_bytes=len(raw),
        row_count=row_count,
        column_count=column_count,
        schema_metadata=metadata.model_dump(mode="json"),
    )
    db.add(dataset)
    try:
        await db.commit()
        await db.refresh(dataset)
    except Exception as exc:
        await db.rollback()
        await run_in_threadpool(delete_object, s3_key)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to persist dataset",
        ) from exc

    return dataset


@router.get("", response_model=list[DatasetResponse])
async def list_datasets(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[Dataset]:
    result = await db.scalars(
        select(Dataset)
        .where(Dataset.user_id == current_user.id)
        .order_by(Dataset.created_at.desc())
    )
    return list(result)


@router.get("/{dataset_id}", response_model=DatasetResponse)
async def get_dataset(
    dataset_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Dataset:
    return await _get_owned_dataset(dataset_id, current_user.id, db)


@router.delete("/{dataset_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_dataset(
    dataset_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    dataset = await _get_owned_dataset(dataset_id, current_user.id, db)
    s3_key = dataset.s3_key

    await db.delete(dataset)
    await db.commit()

    try:
        await run_in_threadpool(delete_object, s3_key)
    except Exception:
        pass
