FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential libgomp1 \
    && rm -rf /var/lib/apt/lists/*

COPY shared /app/shared
COPY services/ml-worker /app/ml-worker

RUN pip install -e /app/shared && pip install -e /app/ml-worker

WORKDIR /app/ml-worker

CMD ["celery", "-A", "app.celery_app", "worker", "--loglevel=info", "--concurrency=1"]
