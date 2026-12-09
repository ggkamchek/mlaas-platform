from celery import Celery

from app.config import settings
from automl_shared.constants import TRAINING_QUEUE

celery_app = Celery(
    "ml_worker",
    broker=settings.redis_url,
    backend=settings.redis_url,
)

celery_app.conf.update(
    task_serializer="json",
    result_serializer="json",
    accept_content=["json"],
    timezone="UTC",
    enable_utc=True,
    task_default_queue=TRAINING_QUEUE,
    imports=("app.tasks",),
    broker_connection_retry_on_startup=True,
    worker_prefetch_multiplier=1,
    task_acks_late=True,
)
