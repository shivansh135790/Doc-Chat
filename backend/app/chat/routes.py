from __future__ import annotations

import json
import logging
import re
import time
from collections.abc import Iterator
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, Response, status
from fastapi.responses import StreamingResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth.utils import get_current_user
from app.chat.prompts import FALLBACK_ANSWER, SYSTEM_PROMPT, build_user_prompt
from app.chat.retrieval import is_broad_document_query, retrieve_relevant_chunks
from app.database import get_db
from app.models import Conversation, Document, Message, User
from app.schemas import ChatRequest, ConversationDetailResponse, ConversationResponse
from app.services.cache import query_cache
from app.services.embeddings import EmbeddingProvider, get_embedding_provider
from app.services.llm import GenerationMetrics, LLMProvider, get_llm_provider

logger = logging.getLogger(__name__)

router = APIRouter(tags=["chat"])


def _sse_event(payload: dict[str, Any]) -> str:
    return f"data: {json.dumps(payload)}\n\n"


def _resolve_conversation(
    db: Session,
    user_id: int,
    question: str,
    conversation_id: int | str | None,
    document_id: int | None,
) -> Conversation:
    if conversation_id is not None and str(conversation_id).strip() not in ("", "new"):
        try:
            conv_pk = int(conversation_id)
        except (TypeError, ValueError) as exc:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Conversation not found.",
            ) from exc

        conversation = db.scalar(
            select(Conversation).where(
                Conversation.id == conv_pk,
                Conversation.user_id == user_id,
            )
        )
        if conversation is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Conversation not found.",
            )
        return conversation

    if document_id is not None:
        owned_doc = db.scalar(
            select(Document).where(Document.id == document_id, Document.user_id == user_id)
        )
        if owned_doc is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Document not found.",
            )

    title = question.strip()[:80]
    conversation = Conversation(
        user_id=user_id,
        document_id=document_id,
        title=title or "New conversation",
    )
    db.add(conversation)
    db.flush()
    return conversation


@router.post("/chat")
def chat(
    payload: ChatRequest,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
    embedding_provider: Annotated[EmbeddingProvider, Depends(get_embedding_provider)],
    llm_provider: Annotated[LLMProvider, Depends(get_llm_provider)],
) -> StreamingResponse:
    question = payload.question.strip()
    if not question:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Question cannot be empty.",
        )

    is_existing_conversation = (
        payload.conversation_id is not None
        and str(payload.conversation_id).strip() not in ("", "new")
    )
    conversation = _resolve_conversation(
        db=db,
        user_id=current_user.id,
        question=question,
        conversation_id=payload.conversation_id,
        document_id=payload.document_id,
    )

    recent_history: list[tuple[str, str]] = []
    if is_existing_conversation:
        prior_rows = db.scalars(
            select(Message)
            .where(Message.conversation_id == conversation.id)
            .order_by(Message.id.desc())
            .limit(6)
        ).all()
        recent_history = [(m.role, m.content) for m in reversed(prior_rows)]

    is_overview = is_broad_document_query(question, has_history=bool(recent_history))
    last_user_question = next(
        (content for role, content in reversed(recent_history) if role == "user"),
        None,
    )
    is_repeat_of_last = (
        last_user_question is not None
        and " ".join(last_user_question.strip().lower().split())
        == " ".join(question.lower().split())
    )
    is_followup = (
        bool(recent_history)
        and not is_overview
        and not is_repeat_of_last
        and len(question.split()) <= 8
    )

    retrieval_query = question
    if is_followup and last_user_question:
        retrieval_query = f"{last_user_question} {question}"

    user_message = Message(
        conversation_id=conversation.id,
        role="user",
        content=question,
        sources=None,
    )
    db.add(user_message)
    db.commit()

    cached = (
        None
        if is_followup
        else query_cache.get(
            user_id=current_user.id,
            question=question,
            document_id=payload.document_id,
        )
    )

    def event_stream() -> Iterator[str]:
        request_start = time.perf_counter()

        if cached is not None:
            answer_text: str = cached["answer"]
            citations: list[dict[str, Any]] = cached["sources"]
            yield _sse_event({"type": "token", "token": answer_text, "conversation_id": conversation.id})
            assistant_msg = Message(
                conversation_id=conversation.id,
                role="assistant",
                content=answer_text,
                sources=citations,
            )
            db.add(assistant_msg)
            db.commit()
            latency_ms = round((time.perf_counter() - request_start) * 1000, 2)
            yield _sse_event(
                {
                    "type": "sources",
                    "sources": citations,
                    "conversation_id": conversation.id,
                    "cached": True,
                    "metrics": {
                        "latency_ms": latency_ms,
                        "prompt_tokens": 0,
                        "completion_tokens": 0,
                        "estimated_cost_usd": 0.0,
                    },
                }
            )
            yield "data: [DONE]\n\n"
            return

        chunks, is_grounded = retrieve_relevant_chunks(
            db=db,
            user_id=current_user.id,
            question=retrieval_query,
            embedding_provider=embedding_provider,
            document_id=payload.document_id,
            allow_overview=is_overview,
        )

        if not is_grounded or not chunks:
            answer_text = FALLBACK_ANSWER
            citations = []
            yield _sse_event({"type": "token", "token": answer_text, "conversation_id": conversation.id})
            assistant_msg = Message(
                conversation_id=conversation.id,
                role="assistant",
                content=answer_text,
                sources=citations,
            )
            db.add(assistant_msg)
            db.commit()
            latency_ms = round((time.perf_counter() - request_start) * 1000, 2)
            yield _sse_event(
                {
                    "type": "sources",
                    "sources": citations,
                    "conversation_id": conversation.id,
                    "cached": False,
                    "metrics": {
                        "latency_ms": latency_ms,
                        "prompt_tokens": 0,
                        "completion_tokens": 0,
                        "estimated_cost_usd": 0.0,
                    },
                }
            )
            yield "data: [DONE]\n\n"
            return

        citations = [chunk.to_citation() for chunk in chunks]
        user_prompt = build_user_prompt(
            question=question,
            chunks=chunks,
            is_overview=is_overview,
            history=recent_history,
        )
        metrics = GenerationMetrics(model=llm_provider.model_name)
        collected_tokens: list[str] = []

        try:
            for token in llm_provider.stream_answer(
                system_prompt=SYSTEM_PROMPT,
                user_prompt=user_prompt,
                metrics=metrics,
            ):
                collected_tokens.append(token)
                yield _sse_event(
                    {"type": "token", "token": token, "conversation_id": conversation.id}
                )
        except Exception as exc:
            logger.exception("LLM streaming failed for conversation_id=%d", conversation.id)
            safe_detail = re.sub(r"(sk-|gsk_)[A-Za-z0-9_-]+", r"\1***", str(exc))
            safe_detail = safe_detail.splitlines()[0][:240] if safe_detail else type(exc).__name__
            yield _sse_event(
                {
                    "type": "error",
                    "detail": f"AI provider error ({type(exc).__name__}): {safe_detail}",
                    "conversation_id": conversation.id,
                }
            )
            yield "data: [DONE]\n\n"
            return

        full_answer = "".join(collected_tokens).strip() or FALLBACK_ANSWER
        if full_answer == FALLBACK_ANSWER or full_answer.startswith(
            "Sorry, I couldn't find information about that in your uploaded documents"
        ):
            citations = []

        assistant_msg = Message(
            conversation_id=conversation.id,
            role="assistant",
            content=full_answer,
            sources=citations,
        )
        db.add(assistant_msg)
        db.commit()

        if not is_followup:
            query_cache.set(
                user_id=current_user.id,
                question=question,
                document_id=payload.document_id,
                value={"answer": full_answer, "sources": citations},
            )

        total_latency_ms = round((time.perf_counter() - request_start) * 1000, 2)
        logger.info(
            "chat_complete user_id=%d conversation_id=%d latency_ms=%.2f tokens_in=%d tokens_out=%d cost_usd=%.6f",
            current_user.id,
            conversation.id,
            total_latency_ms,
            metrics.prompt_tokens,
            metrics.completion_tokens,
            metrics.estimated_cost_usd,
        )

        yield _sse_event(
            {
                "type": "sources",
                "sources": citations,
                "conversation_id": conversation.id,
                "cached": False,
                "metrics": {
                    "latency_ms": total_latency_ms,
                    "prompt_tokens": metrics.prompt_tokens,
                    "completion_tokens": metrics.completion_tokens,
                    "estimated_cost_usd": metrics.estimated_cost_usd,
                },
            }
        )
        yield "data: [DONE]\n\n"

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.get("/conversations", response_model=list[ConversationResponse])
def list_conversations(
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
) -> list[Conversation]:
    stmt = (
        select(Conversation)
        .where(Conversation.user_id == current_user.id)
        .order_by(Conversation.created_at.desc(), Conversation.id.desc())
    )
    return list(db.scalars(stmt).all())


@router.get("/conversations/{conversation_id}", response_model=ConversationDetailResponse)
def get_conversation(
    conversation_id: int,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
) -> Conversation:
    conversation = db.scalar(
        select(Conversation).where(
            Conversation.id == conversation_id,
            Conversation.user_id == current_user.id,
        )
    )
    if conversation is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Conversation not found.",
        )
    return conversation


@router.delete("/conversations/{conversation_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_conversation(
    conversation_id: int,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
) -> Response:
    conversation = db.scalar(
        select(Conversation).where(
            Conversation.id == conversation_id,
            Conversation.user_id == current_user.id,
        )
    )
    if conversation is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Conversation not found.",
        )

    db.delete(conversation)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
