from functools import lru_cache
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "DocChat API"
    app_version: str = "1.0.0"

    # Database
    database_url: str = "postgresql+psycopg2://docchat:docchat@localhost:5432/docchat"

    # Auth / JWT
    jwt_secret_key: str = "dev-secret-change-in-production-min-32-bytes"
    jwt_algorithm: str = "HS256"
    jwt_access_token_expire_minutes: int = 1440

    # Providers
    llm_provider: Literal["openai", "anthropic", "groq", "mock"] = "openai"
    embedding_provider: Literal["openai", "local"] = "openai"
    openai_api_key: str = ""
    openai_chat_model: str = "gpt-4o-mini"
    openai_embedding_model: str = "text-embedding-3-small"
    groq_api_key: str = ""
    groq_chat_model: str = "llama-3.3-70b-versatile"
    anthropic_api_key: str = ""
    anthropic_chat_model: str = "claude-3-5-sonnet-latest"
    embedding_dim: int = 1536

    # Ingestion
    chunk_size_tokens: int = 500
    chunk_overlap_tokens: int = 75
    embedding_batch_size: int = 64
    max_upload_size_mb: int = 20

    # Retrieval & Reranking
    retrieval_candidate_k: int = 20
    retrieval_top_k: int = 5
    min_similarity_threshold: float = 0.25
    enable_hybrid_search: bool = True
    enable_reranking: bool = True
    reranker_backend: Literal["lexical", "cross_encoder"] = "lexical"
    cross_encoder_model: str = "cross-encoder/ms-marco-MiniLM-L-6-v2"

    # Cache & Rate Limiting
    cache_ttl_seconds: int = 300
    rate_limit_enabled: bool = True
    rate_limit_requests: int = 60
    rate_limit_window_seconds: int = 60

    # CORS
    cors_origins: str = "http://localhost:3000,http://127.0.0.1:3000"

    @property
    def max_upload_size_bytes(self) -> int:
        return self.max_upload_size_mb * 1024 * 1024

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
