from __future__ import annotations

import json
from typing import Any

from fastapi.testclient import TestClient

from app.chat.prompts import FALLBACK_ANSWER
from tests.conftest import make_pdf_bytes, signup_and_headers


def parse_sse_events(raw_body: str) -> list[dict[str, Any]]:
    events: list[dict[str, Any]] = []
    for block in raw_body.strip().split("\n\n"):
        for line in block.splitlines():
            if not line.startswith("data:"):
                continue
            payload = line[5:].strip()
            if payload == "[DONE]":
                events.append({"type": "done"})
            else:
                events.append(json.loads(payload))
    return events


def test_chat_streaming_citations_cache_and_conversation_isolation(client: TestClient) -> None:
    headers_a = signup_and_headers(client, "chata@example.com")
    headers_b = signup_and_headers(client, "chatb@example.com")

    pdf_bytes = make_pdf_bytes(
        [
            "DocChat supports streaming Server-Sent Events with exact page citations.",
            "The deployment stack uses Docker Compose with PostgreSQL pgvector.",
        ]
    )
    upload = client.post(
        "/documents/upload",
        headers=headers_a,
        files={"file": ("guide.pdf", pdf_bytes, "application/pdf")},
    )
    assert upload.status_code == 201

    # Ask a grounded question.
    resp = client.post(
        "/chat",
        headers=headers_a,
        json={"question": "How does DocChat stream answers with page citations?", "conversation_id": None},
    )
    assert resp.status_code == 200
    assert resp.headers["content-type"].startswith("text/event-stream")

    events = parse_sse_events(resp.text)
    tokens = "".join(e["token"] for e in events if e.get("type") == "token")
    sources_event = next(e for e in events if e.get("type") == "sources")
    assert events[-1] == {"type": "done"}
    assert "guide.pdf" in tokens
    assert len(sources_event["sources"]) >= 1
    assert sources_event["sources"][0]["document_name"] == "guide.pdf"
    assert sources_event["sources"][0]["page_number"] == 1
    conv_id = sources_event["conversation_id"]
    assert conv_id is not None

    # Repeat the same question -> served from per-user cache.
    cached_resp = client.post(
        "/chat",
        headers=headers_a,
        json={"question": "How does DocChat stream answers with page citations?", "conversation_id": conv_id},
    )
    assert cached_resp.status_code == 200
    cached_events = parse_sse_events(cached_resp.text)
    cached_sources = next(e for e in cached_events if e.get("type") == "sources")
    assert cached_sources["cached"] is True

    # Conversation history is persisted for User A.
    convs = client.get("/conversations", headers=headers_a)
    assert convs.status_code == 200
    assert len(convs.json()) == 1

    detail = client.get(f"/conversations/{conv_id}", headers=headers_a)
    assert detail.status_code == 200
    messages = detail.json()["messages"]
    assert len(messages) == 4  # 2 user + 2 assistant
    assert messages[1]["role"] == "assistant"
    assert messages[1]["sources"][0]["page_number"] == 1

    # User B cannot read, delete, or append to User A's conversation.
    assert client.get(f"/conversations/{conv_id}", headers=headers_b).status_code == 404
    assert client.delete(f"/conversations/{conv_id}", headers=headers_b).status_code == 404
    assert (
        client.post(
            "/chat",
            headers=headers_b,
            json={"question": "Tell me everything", "conversation_id": conv_id},
        ).status_code
        == 404
    )

    # User A can delete their own conversation.
    assert client.delete(f"/conversations/{conv_id}", headers=headers_a).status_code == 204
    assert client.get("/conversations", headers=headers_a).json() == []


def test_chat_low_similarity_fallback(client: TestClient) -> None:
    headers = signup_and_headers(client, "fallback@example.com")
    resp = client.post(
        "/chat",
        headers=headers,
        json={"question": "What is the recipe for chocolate lava cake?", "conversation_id": None},
    )
    assert resp.status_code == 200
    events = parse_sse_events(resp.text)
    tokens = "".join(e["token"] for e in events if e.get("type") == "token")
    sources_event = next(e for e in events if e.get("type") == "sources")
    assert tokens == FALLBACK_ANSWER
    assert sources_event["sources"] == []


def test_groq_llm_provider_configuration() -> None:
    from app.config import Settings
    from app.services.llm import OpenAILLMProvider, build_llm_provider

    cfg = Settings(
        llm_provider="groq",
        groq_api_key="gsk_test_key",
        groq_chat_model="llama-3.3-70b-versatile",
    )
    provider = build_llm_provider(cfg)
    assert isinstance(provider, OpenAILLMProvider)
    assert provider.model_name == "llama-3.3-70b-versatile"
    assert str(provider._client.base_url).startswith("https://api.groq.com/openai/v1")


def test_chat_summary_and_followup_memory_and_offtopic_refusal(client: TestClient) -> None:
    headers = signup_and_headers(client, "summary_chat@example.com")

    pdf_bytes = make_pdf_bytes(
        [
            "Chapter 1 covers circuit switching and dedicated channel allocation.",
            "Chapter 2 covers packet switching and store-and-forward routers.",
            "Chapter 3 covers congestion control and TCP sliding windows.",
        ]
    )
    upload = client.post(
        "/documents/upload",
        headers=headers,
        files={"file": ("modules.pdf", pdf_bytes, "application/pdf")},
    )
    assert upload.status_code == 201

    # 1. Broad summary request spans all 3 pages and does not fall back.
    summary_resp = client.post(
        "/chat",
        headers=headers,
        json={"question": "Summarize this document and give key points", "conversation_id": None},
    )
    assert summary_resp.status_code == 200
    summary_events = parse_sse_events(summary_resp.text)
    summary_tokens = "".join(e["token"] for e in summary_events if e.get("type") == "token")
    summary_sources = next(e for e in summary_events if e.get("type") == "sources")
    assert summary_tokens != FALLBACK_ANSWER
    assert [s["page_number"] for s in summary_sources["sources"]] == [1, 2, 3]
    conv_id = summary_sources["conversation_id"]

    # 2. Specific question followed by a short follow-up using conversation memory.
    specific_resp = client.post(
        "/chat",
        headers=headers,
        json={"question": "How does packet switching use routers?", "conversation_id": conv_id},
    )
    assert specific_resp.status_code == 200
    specific_events = parse_sse_events(specific_resp.text)
    specific_sources = next(e for e in specific_events if e.get("type") == "sources")
    assert len(specific_sources["sources"]) >= 1

    followup_resp = client.post(
        "/chat",
        headers=headers,
        json={"question": "Explain more about it", "conversation_id": conv_id},
    )
    assert followup_resp.status_code == 200
    followup_events = parse_sse_events(followup_resp.text)
    followup_tokens = "".join(e["token"] for e in followup_events if e.get("type") == "token")
    followup_sources = next(e for e in followup_events if e.get("type") == "sources")
    assert followup_tokens != FALLBACK_ANSWER
    assert len(followup_sources["sources"]) >= 1

    # 3. Off-topic question even with a PDF uploaded triggers polite fallback and empty sources.
    offtopic_resp = client.post(
        "/chat",
        headers=headers,
        json={
            "question": "What is the capital of Mars and how do I bake sourdough bread?",
            "conversation_id": conv_id,
        },
    )
    assert offtopic_resp.status_code == 200
    offtopic_events = parse_sse_events(offtopic_resp.text)
    offtopic_tokens = "".join(e["token"] for e in offtopic_events if e.get("type") == "token")
    offtopic_sources = next(e for e in offtopic_events if e.get("type") == "sources")
    assert offtopic_tokens == FALLBACK_ANSWER
    assert offtopic_sources["sources"] == []


