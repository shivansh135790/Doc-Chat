from __future__ import annotations

from dataclasses import dataclass

import pymupdf
from sqlalchemy.orm import Session

from app.config import Settings, get_settings
from app.models import Chunk, Document
from app.services.embeddings import EmbeddingProvider, build_embedding_provider


class IngestionError(ValueError):
    """Raised when a PDF cannot be validated or ingested."""


@dataclass(frozen=True)
class PageText:
    page_number: int
    text: str


@dataclass(frozen=True)
class TextChunk:
    page_number: int
    content: str


def validate_pdf_bytes(filename: str, content: bytes, max_size_bytes: int) -> None:
    if not filename or not filename.lower().endswith(".pdf"):
        raise IngestionError("Only PDF files are supported.")
    if not content:
        raise IngestionError("The uploaded PDF file is empty.")
    if len(content) > max_size_bytes:
        max_mb = max_size_bytes // (1024 * 1024)
        raise IngestionError(f"File exceeds the {max_mb} MB size limit.")
    if not content.lstrip().startswith(b"%PDF-"):
        raise IngestionError("The uploaded file is not a valid PDF document.")


def extract_pages_from_pdf(content: bytes) -> tuple[int, list[PageText]]:
    """Extract cleaned text per page from PDF bytes using PyMuPDF."""
    try:
        pdf = pymupdf.open(stream=content, filetype="pdf")
    except Exception as exc:
        raise IngestionError("Could not read the PDF file. It may be corrupted.") from exc

    try:
        page_count = len(pdf)
        if page_count == 0:
            raise IngestionError("The PDF has no pages.")

        pages: list[PageText] = []
        for idx in range(page_count):
            raw_text = pdf[idx].get_text("text") or ""
            cleaned = "\n".join(line.strip() for line in raw_text.splitlines() if line.strip())
            if cleaned:
                pages.append(PageText(page_number=idx + 1, text=cleaned))

        if not pages:
            raise IngestionError(
                "No extractable text was found in this PDF. Scanned image-only PDFs are not supported yet."
            )
        return page_count, pages
    finally:
        pdf.close()


def chunk_pages(
    pages: list[PageText],
    chunk_size_tokens: int = 500,
    chunk_overlap_tokens: int = 75,
) -> list[TextChunk]:
    """Split each page's text into overlapping word-approximated token chunks while preserving page_number."""
    if chunk_size_tokens <= 0:
        raise ValueError("chunk_size_tokens must be positive.")
    overlap = max(0, min(chunk_overlap_tokens, chunk_size_tokens - 1))

    # Approximate 1 token ~= 0.75 English words => ~375 words per 500 tokens.
    words_per_chunk = max(20, int(chunk_size_tokens * 0.75))
    overlap_words = max(0, min(int(overlap * 0.75), words_per_chunk - 1))
    step = max(1, words_per_chunk - overlap_words)

    chunks: list[TextChunk] = []
    for page in pages:
        words = page.text.split()
        if not words:
            continue
        if len(words) <= words_per_chunk:
            chunks.append(TextChunk(page_number=page.page_number, content=" ".join(words)))
            continue

        for start in range(0, len(words), step):
            window = words[start : start + words_per_chunk]
            if not window:
                break
            chunks.append(TextChunk(page_number=page.page_number, content=" ".join(window)))
            if start + words_per_chunk >= len(words):
                break
    return chunks


def ingest_pdf_document(
    db: Session,
    user_id: int,
    filename: str,
    content: bytes,
    embedding_provider: EmbeddingProvider | None = None,
    settings: Settings | None = None,
) -> Document:
    """Validate, extract, chunk, batch-embed, and store a PDF document in PostgreSQL/pgvector."""
    cfg = settings or get_settings()
    validate_pdf_bytes(filename=filename, content=content, max_size_bytes=cfg.max_upload_size_bytes)
    page_count, pages = extract_pages_from_pdf(content)
    text_chunks = chunk_pages(
        pages=pages,
        chunk_size_tokens=cfg.chunk_size_tokens,
        chunk_overlap_tokens=cfg.chunk_overlap_tokens,
    )
    if not text_chunks:
        raise IngestionError("No text chunks could be generated from this PDF.")

    document = Document(
        user_id=user_id,
        filename=filename,
        page_count=page_count,
        status="PROCESSING",
    )
    db.add(document)
    db.flush()

    provider = embedding_provider or build_embedding_provider(cfg)
    try:
        vectors = provider.embed_texts([chunk.content for chunk in text_chunks])
        if len(vectors) != len(text_chunks):
            raise IngestionError("Embedding count did not match chunk count.")

        chunk_rows = [
            Chunk(
                document_id=document.id,
                user_id=user_id,
                page_number=chunk.page_number,
                content=chunk.content,
                embedding=vector,
            )
            for chunk, vector in zip(text_chunks, vectors, strict=True)
        ]
        db.add_all(chunk_rows)
        document.status = "READY"
        db.commit()
        db.refresh(document)
        return document
    except Exception:
        document.status = "FAILED"
        db.commit()
        raise
