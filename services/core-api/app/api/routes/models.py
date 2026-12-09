from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.db.models import MLModel, User
from app.db.session import get_db
from app.schemas.model import ModelResponse

router = APIRouter(prefix="/models", tags=["models"])


@router.get("", response_model=list[ModelResponse])
async def list_models(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[MLModel]:
    result = await db.scalars(
        select(MLModel)
        .where(MLModel.user_id == current_user.id)
        .order_by(MLModel.created_at.desc())
    )
    return list(result)


@router.get("/{model_id}", response_model=ModelResponse)
async def get_model(
    model_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> MLModel:
    model = await db.scalar(
        select(MLModel).where(
            MLModel.id == model_id, MLModel.user_id == current_user.id
        )
    )
    if model is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Model not found"
        )
    return model
