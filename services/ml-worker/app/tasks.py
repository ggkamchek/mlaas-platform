from uuid import uuid4

from app import db, storage
from app.celery_app import celery_app
from app.config import settings
from app.trainer import train_and_export
from automl_shared.constants import TRAINING_TASK_NAME
from automl_shared.schemas import TrainJobPayload


@celery_app.task(name=TRAINING_TASK_NAME, bind=True)
def train_model(self, payload: dict):
    data = TrainJobPayload.model_validate(payload)
    conn = db.get_conn()
    try:
        db.mark_running(conn, data.job_id)

        raw = storage.download_bytes(data.s3_bucket, data.s3_key)
        result = train_and_export(raw, data)

        model_id = uuid4()
        onnx_key = f"tenants/{data.user_id}/models/{model_id}/model.onnx"
        storage.upload_bytes(onnx_key, result["onnx_bytes"], "application/octet-stream")

        db.complete_job(
            conn,
            data.job_id,
            {
                "id": model_id,
                "user_id": data.user_id,
                "name": f"{result['algorithm_name']} for {data.target_column}",
                "algorithm_name": result["algorithm_name"],
                "task_type": result["task_type"],
                "metrics": result["metrics"],
                "input_schema": result["input_schema"],
                "s3_bucket": settings.MINIO_BUCKET_NAME,
                "onnx_s3_key": onnx_key,
                "onnx_size_bytes": len(result["onnx_bytes"]),
            },
        )
        return {"job_id": str(data.job_id), "model_id": str(model_id)}
    except Exception as exc:  # noqa: BLE001
        db.mark_failed(conn, data.job_id, f"{type(exc).__name__}: {exc}")
        raise
    finally:
        conn.close()
