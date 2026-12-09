from functools import lru_cache

import boto3
from botocore.client import Config as BotoConfig
from botocore.exceptions import ClientError

from app.core.config import settings


def _endpoint_url() -> str:
    scheme = "https" if settings.MINIO_SECURE else "http"
    return f"{scheme}://{settings.MINIO_ENDPOINT}"


@lru_cache
def get_s3_client():
    return boto3.client(
        "s3",
        endpoint_url=_endpoint_url(),
        aws_access_key_id=settings.MINIO_ROOT_USER,
        aws_secret_access_key=settings.MINIO_ROOT_PASSWORD,
        config=BotoConfig(
            signature_version="s3v4",
            retries={"max_attempts": 3, "mode": "standard"},
        ),
        region_name="us-east-1",
    )


def ensure_bucket() -> None:
    client = get_s3_client()
    try:
        client.head_bucket(Bucket=settings.MINIO_BUCKET_NAME)
    except ClientError:
        client.create_bucket(Bucket=settings.MINIO_BUCKET_NAME)


def upload_bytes(key: str, data: bytes, content_type: str = "text/csv") -> None:
    get_s3_client().put_object(
        Bucket=settings.MINIO_BUCKET_NAME,
        Key=key,
        Body=data,
        ContentType=content_type,
    )


def delete_object(key: str) -> None:
    get_s3_client().delete_object(Bucket=settings.MINIO_BUCKET_NAME, Key=key)
