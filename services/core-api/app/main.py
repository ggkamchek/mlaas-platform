import logging
from contextlib import asynccontextmanager

from fastapi import APIRouter, FastAPI
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes import api_keys, auth, datasets, models, training_jobs
from app.services.storage import ensure_bucket

logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    try:
        await run_in_threadpool(ensure_bucket)
    except Exception as exc:  # storage may be unavailable in some environments
        logger.warning("MinIO bucket check failed: %s", exc)
    yield


app = FastAPI(title="AutoML Core API", version="0.1.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

api_v1 = APIRouter(prefix="/api/v1")
api_v1.include_router(auth.router)
api_v1.include_router(api_keys.router)
api_v1.include_router(datasets.router)
api_v1.include_router(training_jobs.router)
api_v1.include_router(models.router)
app.include_router(api_v1)


@app.get("/health", tags=["health"])
async def health() -> dict[str, str]:
    return {"status": "ok"}
