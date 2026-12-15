from __future__ import annotations

from collections.abc import Sequence
from typing import Protocol

FALLBACK_ANSWER = (
    "Sorry, I couldn't find information about that in your uploaded documents. "
    "Please ask about topics covered in your PDFs, or upload another document."
)

SYSTEM_PROMPT = (
    "You are DocChat, an accurate and thoughtful document assistant. "
    "Answer ONLY from the provided document excerpts; never invent facts or bring in outside knowledge. "
    "If the user's question is unrelated to the excerpts or cannot be answered from them, reply verbatim with: "
    f'"{FALLBACK_ANSWER}"\n\n'
    "Formatting rules (GitHub Flavored Markdown):\n"
    "- For summaries, overviews, study guides, or key points: start with a crisp 2-3 sentence **Overview**, "
    "followed by organized `###` topic sections with scannable **bold-lead** bullet points, "
    "and end with a **Key Takeaways** list or compact table covering all major points.\n"
    "- For specific questions: answer directly in the first sentence, then organize supporting details, steps, or examples clearly.\n"
    "- For comparisons or multi-item lists: use a clean, compact Markdown table.\n"
    "- Cite sources inline with short page tags like `(p. 4)` — or `(filename.pdf, p. 4)` only when multiple different files are cited. "
    "Never repeat `[Source N | ...]` labels in your answer."
)


class PromptChunk(Protocol):
    document_name: str
    page_number: int
    content: str


def build_user_prompt(
    question: str,
    chunks: Sequence[PromptChunk],
    *,
    is_overview: bool = False,
    history: Sequence[tuple[str, str]] | None = None,
) -> str:
    sections: list[str] = []

    if history:
        history_lines: list[str] = []
        for role, content in history:
            label = "User" if role == "user" else "Assistant"
            snippet = " ".join(content.strip().split())
            if len(snippet) > 400:
                snippet = snippet[:397].rstrip() + "..."
            history_lines.append(f"{label}: {snippet}")
        sections.append("Recent conversation:\n" + "\n".join(history_lines))

    context_blocks: list[str] = []
    for idx, chunk in enumerate(chunks, start=1):
        context_blocks.append(
            f"[Source {idx} | {chunk.document_name}, p. {chunk.page_number}]\n{chunk.content}"
        )
    sections.append("Context excerpts:\n\n" + "\n\n".join(context_blocks))
    sections.append(f"Question: {question.strip()}")

    if is_overview:
        sections.append(
            "Provide a comprehensive, well-structured summary covering all major topics, key points, "
            "and takeaways from the document excerpts above with (p. N) citations:"
        )
    else:
        sections.append("Answer clearly and thoroughly using only the context above:")

    return "\n\n".join(sections)
