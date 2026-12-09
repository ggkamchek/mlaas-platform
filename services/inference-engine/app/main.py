import time
from contextlib import asynccontextmanager
from uuid import UUID

from fastapi import Body, Depends, FastAPI, Response
from fastapi.middleware.cors import CORSMiddleware

from app import db
from app.auth import require_api_key
from app.cache import CachedKey
from app.predictor import predict
from app.schemas import PredictionResponse


@asynccontextmanager
async def lifespan(app: FastAPI):
    await db.init_pool()
    yield
    await db.close_pool()


app = FastAPI(title="AutoML Inference Engine", version="0.1.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health", tags=["health"])
async def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post(
    "/v1/predict/{model_id}",
    response_model=PredictionResponse,
    tags=["predict"],
)
async def predict_endpoint(
    model_id: UUID,
    response: Response,
    body: dict = Body(...),
    key: CachedKey = Depends(require_api_key),
) -> PredictionResponse:
    start = time.perf_counter()
    prediction, probabilities, task_type = await predict(model_id, key.user_id, body)
    elapsed_ms = (time.perf_counter() - start) * 1000
    response.headers["X-Process-Time-Ms"] = f"{elapsed_ms:.2f}"
    return PredictionResponse(
        model_id=model_id,
        task_type=task_type,
        prediction=prediction,
        probabilities=probabilities,
    )
