from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.concurrency import run_in_threadpool
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.celery_app import celery_app
from app.db.models import Dataset, TrainingJob, User
from app.db.session import get_db
from app.schemas.training_job import TrainingJobCreate, TrainingJobResponse
from automl_shared.constants import TRAINING_QUEUE, TRAINING_TASK_NAME
from automl_shared.schemas import TrainJobPayload

router = APIRouter(prefix="/training-jobs", tags=["training-jobs"])


async def _get_owned_job(
    job_id: UUID, user_id: UUID, db: AsyncSession
) -> TrainingJob:
    job = await db.scalar(
        select(TrainingJob).where(
            TrainingJob.id == job_id, TrainingJob.user_id == user_id
        )
    )
    if job is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Training job not found"
        )
    return job


@router.post(
    "", response_model=TrainingJobResponse, status_code=status.HTTP_201_CREATED
)
async def create_training_job(
    payload: TrainingJobCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> TrainingJob:
    dataset = await db.scalar(
        select(Dataset).where(
            Dataset.id == payload.dataset_id, Dataset.user_id == current_user.id
        )
    )
    if dataset is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Dataset not found"
        )

    columns = {
        column["name"]
        for column in (dataset.schema_metadata or {}).get("columns", [])
    }
    if payload.target_column not in columns:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Target column '{payload.target_column}' not found in dataset",
        )

    feature_columns = payload.training_config.feature_columns
    if feature_columns:
        missing = [name for name in feature_columns if name not in columns]
        if missing:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Unknown feature columns: {missing}",
            )
        if payload.target_column in feature_columns:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Target column must not be listed as a feature column",
            )

    job = TrainingJob(
        user_id=current_user.id,
        dataset_id=dataset.id,
        task_type=payload.task_type.value,
        target_column=payload.target_column,
        training_config=payload.training_config.model_dump(mode="json"),
        status="PENDING",
    )
    db.add(job)
    await db.commit()
    await db.refresh(job)

    task_payload = TrainJobPayload(
        job_id=job.id,
        user_id=current_user.id,
        dataset_id=dataset.id,
        s3_bucket=dataset.s3_bucket,
        s3_key=dataset.s3_key,
        task_type=payload.task_type,
        target_column=payload.target_column,
        training_config=payload.training_config,
    )

    try:
        async_result = await run_in_threadpool(
            celery_app.send_task,
            TRAINING_TASK_NAME,
            kwargs={"payload": task_payload.model_dump(mode="json")},
            queue=TRAINING_QUEUE,
        )
    except Exception as exc:
        job.status = "FAILED"
        job.error_message = f"Failed to enqueue training task: {exc}"
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Failed to enqueue training task",
        ) from exc

    job.celery_task_id = async_result.id
    await db.commit()
    await db.refresh(job)
    return job


@router.get("", response_model=list[TrainingJobResponse])
async def list_training_jobs(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[TrainingJob]:
    result = await db.scalars(
        select(TrainingJob)
        .where(TrainingJob.user_id == current_user.id)
        .order_by(TrainingJob.created_at.desc())
    )
    return list(result)


@router.get("/{job_id}", response_model=TrainingJobResponse)
async def get_training_job(
    job_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> TrainingJob:
    return await _get_owned_job(job_id, current_user.id, db)
