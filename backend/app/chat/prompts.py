from __future__ import annotations

from collections.abc import Sequence
from typing import Protocol

FALLBACK_ANSWER = "I couldn't find this in your documents."

SYSTEM_PROMPT = (
    "You are DocChat, a precise document question-answering assistant. "
    "Answer the user's question using ONLY the provided document excerpts; do not invent facts or use outside knowledge. "
    "Format responses cleanly in GitHub Flavored Markdown: lead with a concise direct summary, "
    "use ### headings and bullet points with **bold** key terms for explanations, "
    "or a compact Markdown table when listing or comparing multiple items. "
    "Use short inline page citations like (p. 4) — or (filename.pdf, p. 4) only when multiple different files are cited — "
    "and do NOT repeat '[Source N | ...]' tags inside your answer. "
    f"If the excerpts do not contain enough information to answer the question, reply exactly with: \"{FALLBACK_ANSWER}\""
)


class PromptChunk(Protocol):
    document_name: str
    page_number: int
    content: str


def build_user_prompt(question: str, chunks: Sequence[PromptChunk]) -> str:
    context_blocks: list[str] = []
    for idx, chunk in enumerate(chunks, start=1):
        context_blocks.append(
            f"[Source {idx} | {chunk.document_name}, p. {chunk.page_number}]\n{chunk.content}"
        )
    context_text = "\n\n".join(context_blocks)
    return (
        f"Context excerpts:\n\n{context_text}\n\n"
        f"Question: {question.strip()}\n\n"
        "Answer clearly and concisely using only the context above:"
    )
