from urllib.parse import quote_plus

from pydantic import computed_field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=("../../.env", ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    POSTGRES_USER: str
    POSTGRES_PASSWORD: str
    POSTGRES_DB: str
    POSTGRES_HOST: str = "localhost"  # В Docker будет "postgres"
    POSTGRES_PORT: int = 5432

    MINIO_ENDPOINT: str = "localhost:9000"  # В Docker будет "minio:9000"
    MINIO_ROOT_USER: str
    MINIO_ROOT_PASSWORD: str
    MINIO_BUCKET_NAME: str = "automl-storage"
    MINIO_SECURE: bool = False

    API_KEY_CACHE_TTL_SEC: int = 60
    MODEL_CACHE_TTL_SEC: int = 300
    MODEL_CACHE_MAX: int = 64

    @computed_field
    @property
    def database_dsn(self) -> str:
        return (
            f"postgresql://{quote_plus(self.POSTGRES_USER)}:"
            f"{quote_plus(self.POSTGRES_PASSWORD)}@"
            f"{self.POSTGRES_HOST}:{self.POSTGRES_PORT}/{self.POSTGRES_DB}"
        )

    @computed_field
    @property
    def s3_endpoint_url(self) -> str:
        scheme = "https" if self.MINIO_SECURE else "http"
        return f"{scheme}://{self.MINIO_ENDPOINT}"


settings = Settings()
