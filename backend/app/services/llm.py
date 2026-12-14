from __future__ import annotations

import logging
import re
import time
from abc import ABC, abstractmethod
from collections.abc import Iterator
from dataclasses import dataclass
from functools import lru_cache

from app.config import Settings, get_settings

logger = logging.getLogger(__name__)

# Approximate per-1M-token USD pricing for telemetry estimates.
MODEL_PRICING_PER_1M: dict[str, tuple[float, float]] = {
    "gpt-4o-mini": (0.15, 0.60),
    "gpt-4o": (2.50, 10.00),
    "llama-3.3-70b-versatile": (0.59, 0.79),
    "llama-3.1-8b-instant": (0.05, 0.08),
    "claude-3-5-sonnet-latest": (3.00, 15.00),
    "claude-3-5-haiku-latest": (0.80, 4.00),
}


def estimate_tokens(text: str) -> int:
    if not text:
        return 0
    return max(1, int(len(text.split()) * 1.3))


def estimate_cost_usd(model: str, prompt_tokens: int, completion_tokens: int) -> float:
    input_rate, output_rate = MODEL_PRICING_PER_1M.get(model, (0.50, 1.50))
    return round((prompt_tokens * input_rate + completion_tokens * output_rate) / 1_000_000, 6)


@dataclass
class GenerationMetrics:
    model: str
    latency_ms: float = 0.0
    prompt_tokens: int = 0
    completion_tokens: int = 0
    estimated_cost_usd: float = 0.0


class LLMProvider(ABC):
    model_name: str

    @abstractmethod
    def stream_answer(
        self,
        system_prompt: str,
        user_prompt: str,
        metrics: GenerationMetrics | None = None,
    ) -> Iterator[str]:
        """Yield answer tokens incrementally and populate metrics if provided."""


class OpenAILLMProvider(LLMProvider):
    def __init__(
        self,
        api_key: str,
        model: str,
        *,
        base_url: str | None = None,
        api_key_env: str = "OPENAI_API_KEY",
        provider_name: str = "openai",
    ) -> None:
        if not api_key:
            raise RuntimeError(
                f"{api_key_env} is required when LLM_PROVIDER={provider_name}. "
                f"Set {api_key_env} or switch LLM_PROVIDER=mock."
            )
        from openai import OpenAI

        self._client = OpenAI(api_key=api_key, base_url=base_url)
        self.model_name = model
        self._provider_name = provider_name

    def _pick_fallback_model(self) -> str | None:
        preferred = (
            "llama-3.1-8b-instant",
            "llama-3.3-70b-versatile",
            "meta-llama/llama-4-scout-17b-16e-instruct",
            "openai/gpt-oss-120b",
            "openai/gpt-oss-20b",
            "qwen/qwen3-32b",
            "gemma2-9b-it",
        )
        from openai import OpenAIError

        try:
            available = [
                m.id
                for m in self._client.models.list().data
                if not any(
                    skip in m.id.lower()
                    for skip in ("whisper", "tts", "guard", "playai", "embed", "audio", "safeguard")
                )
            ]
        except OpenAIError:
            return None
        for candidate in preferred:
            if candidate in available and candidate != self.model_name:
                return candidate
        for candidate in available:
            if candidate != self.model_name:
                return candidate
        return None

    def stream_answer(
        self,
        system_prompt: str,
        user_prompt: str,
        metrics: GenerationMetrics | None = None,
    ) -> Iterator[str]:
        from openai import NotFoundError

        start = time.perf_counter()
        prompt_tokens = estimate_tokens(system_prompt) + estimate_tokens(user_prompt)
        collected: list[str] = []

        messages = [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ]
        try:
            stream = self._client.chat.completions.create(
                model=self.model_name,
                messages=messages,  # type: ignore[arg-type]
                temperature=0.1,
                stream=True,
            )
        except NotFoundError:
            fallback = self._pick_fallback_model()
            if not fallback:
                raise
            logger.warning(
                "Model %s not found on %s; falling back to %s",
                self.model_name,
                self._provider_name,
                fallback,
            )
            self.model_name = fallback
            stream = self._client.chat.completions.create(
                model=self.model_name,
                messages=messages,  # type: ignore[arg-type]
                temperature=0.1,
                stream=True,
            )
        for chunk in stream:
            choices = getattr(chunk, "choices", None)
            delta = choices[0].delta.content if choices else None
            if delta:
                collected.append(delta)
                yield delta

        if metrics is not None:
            completion_tokens = estimate_tokens("".join(collected))
            metrics.latency_ms = round((time.perf_counter() - start) * 1000, 2)
            metrics.prompt_tokens = prompt_tokens
            metrics.completion_tokens = completion_tokens
            metrics.estimated_cost_usd = estimate_cost_usd(
                self.model_name, prompt_tokens, completion_tokens
            )
            logger.info(
                "llm_generation model=%s latency_ms=%.2f prompt_tokens=%d completion_tokens=%d cost_usd=%.6f",
                self.model_name,
                metrics.latency_ms,
                metrics.prompt_tokens,
                metrics.completion_tokens,
                metrics.estimated_cost_usd,
            )


class AnthropicLLMProvider(LLMProvider):
    def __init__(self, api_key: str, model: str) -> None:
        if not api_key:
            raise RuntimeError(
                "ANTHROPIC_API_KEY is required when LLM_PROVIDER=anthropic."
            )
        import anthropic

        self._client = anthropic.Anthropic(api_key=api_key)
        self.model_name = model

    def stream_answer(
        self,
        system_prompt: str,
        user_prompt: str,
        metrics: GenerationMetrics | None = None,
    ) -> Iterator[str]:
        start = time.perf_counter()
        prompt_tokens = estimate_tokens(system_prompt) + estimate_tokens(user_prompt)
        collected: list[str] = []

        with self._client.messages.stream(
            model=self.model_name,
            max_tokens=1024,
            system=system_prompt,
            messages=[{"role": "user", "content": user_prompt}],
        ) as stream:
            for text in stream.text_stream:
                if text:
                    collected.append(text)
                    yield text

        if metrics is not None:
            completion_tokens = estimate_tokens("".join(collected))
            metrics.latency_ms = round((time.perf_counter() - start) * 1000, 2)
            metrics.prompt_tokens = prompt_tokens
            metrics.completion_tokens = completion_tokens
            metrics.estimated_cost_usd = estimate_cost_usd(
                self.model_name, prompt_tokens, completion_tokens
            )


class MockLLMProvider(LLMProvider):
    """Deterministic extractive streaming provider for local offline dev and tests."""

    def __init__(self) -> None:
        self.model_name = "mock-grounded-v1"

    def stream_answer(
        self,
        system_prompt: str,
        user_prompt: str,
        metrics: GenerationMetrics | None = None,
    ) -> Iterator[str]:
        start = time.perf_counter()
        prompt_tokens = estimate_tokens(system_prompt) + estimate_tokens(user_prompt)

        # Pull the first cited passage from the structured context prompt.
        match = re.search(
            r"\[Source 1 \| ([^\]]+)\]\n(.+?)(?:\n\n\[Source |\n\nQuestion:|\Z)",
            user_prompt,
            flags=re.DOTALL,
        )
        if match:
            citation_label = match.group(1).strip()
            snippet = " ".join(match.group(2).strip().split())[:280]
            answer = f"Based on your documents ({citation_label}): {snippet}"
        else:
            answer = "I couldn't find this in your documents."

        words = answer.split(" ")
        for idx, word in enumerate(words):
            yield word if idx == 0 else f" {word}"

        if metrics is not None:
            completion_tokens = estimate_tokens(answer)
            metrics.latency_ms = round((time.perf_counter() - start) * 1000, 2)
            metrics.prompt_tokens = prompt_tokens
            metrics.completion_tokens = completion_tokens
            metrics.estimated_cost_usd = 0.0


@lru_cache(maxsize=4)
def _cached_llm_provider(
    provider: str,
    openai_api_key: str,
    openai_model: str,
    groq_api_key: str,
    groq_model: str,
    anthropic_api_key: str,
    anthropic_model: str,
) -> LLMProvider:
    if provider == "mock":
        return MockLLMProvider()
    if provider == "groq":
        return OpenAILLMProvider(
            api_key=groq_api_key,
            model=groq_model,
            base_url="https://api.groq.com/openai/v1",
            api_key_env="GROQ_API_KEY",
            provider_name="groq",
        )
    if provider == "anthropic":
        return AnthropicLLMProvider(
            api_key=anthropic_api_key,
            model=anthropic_model,
        )
    return OpenAILLMProvider(
        api_key=openai_api_key,
        model=openai_model,
    )


def build_llm_provider(settings: Settings | None = None) -> LLMProvider:
    cfg = settings or get_settings()
    return _cached_llm_provider(
        provider=cfg.llm_provider,
        openai_api_key=cfg.openai_api_key,
        openai_model=cfg.openai_chat_model,
        groq_api_key=cfg.groq_api_key,
        groq_model=cfg.groq_chat_model,
        anthropic_api_key=cfg.anthropic_api_key,
        anthropic_model=cfg.anthropic_chat_model,
    )


def get_llm_provider() -> LLMProvider:
    return build_llm_provider()
