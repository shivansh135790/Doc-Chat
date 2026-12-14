from __future__ import annotations

import hashlib
import math
import re
from abc import ABC, abstractmethod
from collections.abc import Sequence
from functools import lru_cache

from app.config import Settings, get_settings

TOKEN_PATTERN = re.compile(r"[a-z0-9]+")


class EmbeddingProvider(ABC):
    @abstractmethod
    def embed_texts(self, texts: Sequence[str]) -> list[list[float]]:
        """Return one embedding vector per input text."""

    def embed_query(self, text: str) -> list[float]:
        return self.embed_texts([text])[0]


class LocalHashEmbeddingProvider(EmbeddingProvider):
    """Deterministic L2-normalized feature-hashing embeddings for offline dev/testing."""

    def __init__(self, dim: int = 1536) -> None:
        self.dim = dim

    def _embed_one(self, text: str) -> list[float]:
        vec = [0.0] * self.dim
        tokens = TOKEN_PATTERN.findall(text.lower())
        if not tokens:
            return vec

        features: list[tuple[str, float]] = [(tok, 1.0) for tok in tokens]
        for i in range(len(tokens) - 1):
            features.append((f"{tokens[i]}_{tokens[i + 1]}", 0.75))

        for feat, weight in features:
            digest = hashlib.blake2b(feat.encode("utf-8"), digest_size=8).digest()
            raw = int.from_bytes(digest, "little")
            idx = raw % self.dim
            sign = 1.0 if ((raw >> 63) & 1) == 0 else -1.0
            vec[idx] += sign * weight

        norm = math.sqrt(sum(v * v for v in vec))
        if norm > 0.0:
            vec = [v / norm for v in vec]
        return vec

    def embed_texts(self, texts: Sequence[str]) -> list[list[float]]:
        return [self._embed_one(t) for t in texts]


class OpenAIEmbeddingProvider(EmbeddingProvider):
    """Batched OpenAI embeddings wrapper."""

    def __init__(self, api_key: str, model: str, batch_size: int = 64) -> None:
        if not api_key:
            raise RuntimeError(
                "OPENAI_API_KEY is required when EMBEDDING_PROVIDER=openai. "
                "Set OPENAI_API_KEY or switch EMBEDDING_PROVIDER=local."
            )
        from openai import OpenAI

        self._client = OpenAI(api_key=api_key)
        self._model = model
        self._batch_size = max(1, batch_size)

    def embed_texts(self, texts: Sequence[str]) -> list[list[float]]:
        if not texts:
            return []
        results: list[list[float]] = []
        items = list(texts)
        for start in range(0, len(items), self._batch_size):
            batch = items[start : start + self._batch_size]
            response = self._client.embeddings.create(model=self._model, input=batch)
            # OpenAI returns embeddings ordered by index.
            ordered = sorted(response.data, key=lambda item: item.index)
            results.extend([list(item.embedding) for item in ordered])
        return results


@lru_cache(maxsize=4)
def _cached_embedding_provider(
    provider: str,
    api_key: str,
    model: str,
    batch_size: int,
    dim: int,
) -> EmbeddingProvider:
    if provider == "local":
        return LocalHashEmbeddingProvider(dim=dim)
    return OpenAIEmbeddingProvider(api_key=api_key, model=model, batch_size=batch_size)


def build_embedding_provider(settings: Settings | None = None) -> EmbeddingProvider:
    cfg = settings or get_settings()
    return _cached_embedding_provider(
        provider=cfg.embedding_provider,
        api_key=cfg.openai_api_key,
        model=cfg.openai_embedding_model,
        batch_size=cfg.embedding_batch_size,
        dim=cfg.embedding_dim,
    )


def get_embedding_provider() -> EmbeddingProvider:
    return build_embedding_provider()
