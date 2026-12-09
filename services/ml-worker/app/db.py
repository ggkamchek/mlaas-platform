import psycopg2
from psycopg2.extras import Json

from app.config import settings


def get_conn():
    return psycopg2.connect(settings.database_dsn)


def mark_running(conn, job_id) -> None:
    with conn.cursor() as cur:
        cur.execute(
            "UPDATE training_jobs SET status='RUNNING', started_at=now(), "
            "error_message=NULL WHERE id=%s",
            (str(job_id),),
        )
    conn.commit()


def mark_failed(conn, job_id, error: str) -> None:
    with conn.cursor() as cur:
        cur.execute(
            "UPDATE training_jobs SET status='FAILED', error_message=%s, "
            "completed_at=now() WHERE id=%s",
            (error[:4000], str(job_id)),
        )
    conn.commit()


def complete_job(conn, job_id, model: dict) -> None:
    with conn.cursor() as cur:
        cur.execute(
            """
            INSERT INTO ml_models (
                id, user_id, training_job_id, name, algorithm_name, task_type,
                metrics, input_schema, s3_bucket, onnx_s3_key, onnx_size_bytes,
                is_active
            ) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,true)
            """,
            (
                str(model["id"]),
                str(model["user_id"]),
                str(job_id),
                model["name"],
                model["algorithm_name"],
                model["task_type"],
                Json(model["metrics"]),
                Json(model["input_schema"]),
                model["s3_bucket"],
                model["onnx_s3_key"],
                int(model["onnx_size_bytes"]),
            ),
        )
        cur.execute(
            "UPDATE training_jobs SET status='COMPLETED', completed_at=now(), "
            "error_message=NULL WHERE id=%s",
            (str(job_id),),
        )
    conn.commit()
