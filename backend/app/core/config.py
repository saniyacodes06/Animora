from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Backend configuration, read from environment variables or backend/.env."""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_env: str = "development"
    app_version: str = "0.1.0"
    # Comma-separated list of frontend origins allowed by CORS.
    frontend_origin: str = "http://localhost:3000"
    # SQLAlchemy URL. Local default uses the local PostgreSQL server (no password).
    # Set DATABASE_URL in backend/.env to point at Neon or another database.
    database_url: str = "postgresql+psycopg://localhost:5432/animora_dev"
    # Clerk frontend API domain, e.g. https://<name>.clerk.accounts.dev. Public, not a secret.
    # Used to find Clerk's public signing keys and to check the token issuer.
    clerk_frontend_api_url: str = ""
    # AI provider settings. The API key is server-only and must never use a NEXT_PUBLIC_ name.
    llm_provider: str = "gemini"
    gemini_api_key: str = ""
    gemini_model: str = "gemini-3.8-flash"
    # Used in order if the main model is overloaded or unavailable. Comma-separated.
    gemini_fallback_models: str = "gemini-3.7-flash,gemini-3.6-flash,gemini-3.5-flash-lite"
    llm_timeout_seconds: int = 45
    # Where rendered MP4 files are written. Git-ignored; use object storage in production.
    media_dir: str = "media"
    # GCS bucket for finished MP4s. Empty means keep files locally (tests and offline dev).
    gcs_bucket: str = ""

    @property
    def cors_origins(self) -> list[str]:
        return [o.strip() for o in self.frontend_origin.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
