from __future__ import annotations

import logging
import math
import re
from dataclasses import dataclass
from typing import Any

from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.config import Settings, get_settings
from app.models import Chunk, Document
from app.services.embeddings import EmbeddingProvider, build_embedding_provider

WORD_PATTERN = re.compile(r"[a-z0-9]+")
BROAD_QUERY_PATTERN = re.compile(
    r"\b("
    r"summarize|summary|overview|tl;?dr|recap|gist|brief"
    r"|key\s?points?|main\s+(?:points?|ideas?|concepts?|topics?)"
    r"|important\s+(?:points?|topics?|concepts?|questions?|q\s*&\s*a)|highlights?|takeaways?|bullet\s+points?"
    r"|study\s+guide|revision\s+notes|cheat\s+sheet|outline|table\s+of\s+contents|all\s+topics"
    r"|list\s+(?:all|the)\s+(?:topics|concepts|definitions|terms|formulas|points|questions)"
    r"|tell\s+(?:me\s+)?about\s+(?:(?:this|the|these|there|their|uploaded)\s+)*(?:pdf|pdfs|doc|docs|document|documents|file|files|notes?|module|chapter)"
    r"|(?:explain|describe|cover|break\s+down)\s+(?:(?:this|the|these|there|their|whole|entire|full)\s+)*(?:pdf|pdfs|doc|docs|document|documents|file|files|notes?|module|chapter)"
    r"|what\s*(?:'s|s|\s+is|\s+are)\s+in\s+(?:this|the|here|it|there|these|pdf|pdfs|doc|docs|document|documents|file|files|notes?)"
    r"|what\s+(?:is|are)\s+(?:this|these)\s+(?:about|covering|explaining)"
    r"|what\s+(?:is|are)\s+(?:this|the|these|there|their)\s+(?:pdf|pdfs|doc|docs|document|documents|file|files|notes?)\s+(?:about|covering|explaining)"
    r"|what\s+does\s+(?:this|the)\s+(?:pdf|pdfs|doc|docs|document|documents|file|files|notes?)\s+(?:say|cover|contain|explain|mean)"
    r"|everything\s+(?:in|from|about)\s+(?:this|the)\s+(?:pdf|pdfs|doc|docs|document|documents|notes?)"
    r")\b",
    flags=re.IGNORECASE,
)
EXPLICIT_DOC_WORDS = frozenset(
    {
        "pdf",
        "pdfs",
        "doc",
        "docs",
        "document",
        "documents",
        "file",
        "files",
        "note",
        "notes",
    }
)
GENERIC_DOC_ANCHOR_WORDS = EXPLICIT_DOC_WORDS | frozenset(
    {
        "tell",
        "explain",
        "describe",
        "summarize",
        "summary",
        "overview",
        "recap",
        "gist",
        "brief",
        "elaborate",
        "clarify",
        "topics",
        "points",
        "contents",
        "inside",
    }
)
GENERIC_DOC_QUERY_WORDS = GENERIC_DOC_ANCHOR_WORDS | frozenset(
    {
        "about",
        "me",
        "more",
        "on",
        "of",
        "in",
        "this",
        "that",
        "the",
        "these",
        "those",
        "there",
        "their",
        "here",
        "it",
        "is",
        "are",
        "was",
        "what",
        "whats",
        "s",
        "whole",
        "entire",
        "full",
        "all",
        "everything",
        "anything",
        "please",
        "pls",
        "plz",
        "can",
        "you",
        "give",
        "a",
        "an",
        "to",
        "for",
        "from",
        "uploaded",
    }
)
logger = logging.getLogger(__name__)


def is_broad_document_query(question: str, has_history: bool = False) -> bool:
    """Return True when the user asks for a document-wide summary, outline, or overview."""
    if BROAD_QUERY_PATTERN.search(question):
        return True
    tokens = WORD_PATTERN.findall(question.lower())
    if (
        1 <= len(tokens) <= 6
        and all(token in GENERIC_DOC_QUERY_WORDS for token in tokens)
        and any(token in GENERIC_DOC_ANCHOR_WORDS for token in tokens)
    ):
        return not has_history or any(token in EXPLICIT_DOC_WORDS for token in tokens)
    return False
STOPWORDS = frozenset(
    {
        "a", "an", "and", "are", "as", "at", "be", "by", "can", "do", "does",
        "for", "from", "how", "i", "in", "is", "it", "me", "my", "of", "on",
        "or", "our", "that", "the", "their", "them", "there", "these", "they",
        "this", "to", "was", "we", "were", "what", "when", "where", "which",
        "who", "why", "will", "with", "you", "your",
    }
)


@dataclass
class RetrievedChunk:
    chunk_id: int
    document_id: int
    document_name: str
    page_number: int
    content: str
    vector_score: float = 0.0
    keyword_score: float = 0.0
    combined_score: float = 0.0

    def to_citation(self) -> dict[str, Any]:
        snippet = " ".join(self.content.split())
        if len(snippet) > 280:
            snippet = snippet[:277].rstrip() + "..."
        return {
            "document_id": self.document_id,
            "document_name": self.document_name,
            "page_number": self.page_number,
            "snippet": snippet,
            "score": round(self.combined_score, 4),
        }


def cosine_similarity(a: list[float], b: list[float]) -> float:
    if not a or not b or len(a) != len(b):
        return 0.0
    dot = sum(x * y for x, y in zip(a, b, strict=True))
    norm_a = math.sqrt(sum(x * x for x in a))
    norm_b = math.sqrt(sum(y * y for y in b))
    if norm_a == 0.0 or norm_b == 0.0:
        return 0.0
    return dot / (norm_a * norm_b)


def _query_terms(query: str) -> list[str]:
    tokens = WORD_PATTERN.findall(query.lower())
    filtered = [tok for tok in tokens if tok not in STOPWORDS and len(tok) > 1]
    return filtered or tokens


def _keyword_score_python(query: str, content: str) -> float:
    terms = _query_terms(query)
    if not terms:
        return 0.0
    content_lower = content.lower()
    content_tokens = WORD_PATTERN.findall(content_lower)
    if not content_tokens:
        return 0.0
    token_set = set(content_tokens)
    unique_terms = set(terms)
    matched = sum(1 for term in unique_terms if term in token_set)
    coverage = matched / len(unique_terms)
    phrase_bonus = 0.25 if query.strip().lower() in content_lower else 0.0
    tf_bonus = min(0.25, sum(content_tokens.count(term) for term in unique_terms) / (len(content_tokens) + 10))
    return min(1.0, coverage + phrase_bonus + tf_bonus)


def _vector_search_postgres(
    db: Session,
    user_id: int,
    query_embedding: list[float],
    limit: int,
    document_id: int | None = None,
) -> list[RetrievedChunk]:
    vector_literal = "[" + ",".join(f"{v:.8f}" for v in query_embedding) + "]"
    doc_filter = "AND c.document_id = :document_id" if document_id is not None else ""
    sql = text(
        f"""
        SELECT
            c.id AS chunk_id,
            c.document_id AS document_id,
            d.filename AS document_name,
            c.page_number AS page_number,
            c.content AS content,
            1 - (c.embedding <=> CAST(:query_vec AS vector)) AS similarity
        FROM chunks c
        JOIN documents d ON d.id = c.document_id
        WHERE c.user_id = :user_id
          AND d.user_id = :user_id
          AND d.status = 'READY'
          {doc_filter}
        ORDER BY c.embedding <=> CAST(:query_vec AS vector) ASC
        LIMIT :limit
        """
    )
    params: dict[str, Any] = {
        "user_id": user_id,
        "query_vec": vector_literal,
        "limit": limit,
    }
    if document_id is not None:
        params["document_id"] = document_id

    rows = db.execute(sql, params).mappings().all()
    return [
        RetrievedChunk(
            chunk_id=int(row["chunk_id"]),
            document_id=int(row["document_id"]),
            document_name=str(row["document_name"]),
            page_number=int(row["page_number"]),
            content=str(row["content"]),
            vector_score=float(row["similarity"]),
            combined_score=float(row["similarity"]),
        )
        for row in rows
    ]


def _keyword_search_postgres(
    db: Session,
    user_id: int,
    question: str,
    limit: int,
    document_id: int | None = None,
) -> list[RetrievedChunk]:
    doc_filter = "AND c.document_id = :document_id" if document_id is not None else ""
    sql = text(
        f"""
        SELECT
            c.id AS chunk_id,
            c.document_id AS document_id,
            d.filename AS document_name,
            c.page_number AS page_number,
            c.content AS content,
            ts_rank_cd(to_tsvector('english', c.content), plainto_tsquery('english', :query)) AS rank_score
        FROM chunks c
        JOIN documents d ON d.id = c.document_id
        WHERE c.user_id = :user_id
          AND d.user_id = :user_id
          AND d.status = 'READY'
          {doc_filter}
          AND to_tsvector('english', c.content) @@ plainto_tsquery('english', :query)
        ORDER BY rank_score DESC
        LIMIT :limit
        """
    )
    params: dict[str, Any] = {
        "user_id": user_id,
        "query": question,
        "limit": limit,
    }
    if document_id is not None:
        params["document_id"] = document_id

    rows = db.execute(sql, params).mappings().all()
    return [
        RetrievedChunk(
            chunk_id=int(row["chunk_id"]),
            document_id=int(row["document_id"]),
            document_name=str(row["document_name"]),
            page_number=int(row["page_number"]),
            content=str(row["content"]),
            keyword_score=float(row["rank_score"]),
            combined_score=float(row["rank_score"]),
        )
        for row in rows
    ]


def _hybrid_search_postgres(
    db: Session,
    user_id: int,
    query_embedding: list[float],
    question: str,
    limit: int,
    document_id: int | None = None,
) -> tuple[list[RetrievedChunk], list[RetrievedChunk]]:
    """Run vector similarity + full-text search in a single Postgres CTE round-trip."""
    vector_literal = "[" + ",".join(f"{v:.8f}" for v in query_embedding) + "]"
    doc_filter = "AND c.document_id = :document_id" if document_id is not None else ""
    sql = text(
        f"""
        WITH vec AS (
            SELECT
                'vec' AS src,
                c.id AS chunk_id,
                c.document_id AS document_id,
                d.filename AS document_name,
                c.page_number AS page_number,
                c.content AS content,
                1 - (c.embedding <=> CAST(:query_vec AS vector)) AS score
            FROM chunks c
            JOIN documents d ON d.id = c.document_id
            WHERE c.user_id = :user_id
              AND d.user_id = :user_id
              AND d.status = 'READY'
              {doc_filter}
            ORDER BY c.embedding <=> CAST(:query_vec AS vector) ASC
            LIMIT :limit
        ),
        kw AS (
            SELECT
                'kw' AS src,
                c.id AS chunk_id,
                c.document_id AS document_id,
                d.filename AS document_name,
                c.page_number AS page_number,
                c.content AS content,
                ts_rank_cd(to_tsvector('english', c.content), plainto_tsquery('english', :query)) AS score
            FROM chunks c
            JOIN documents d ON d.id = c.document_id
            WHERE c.user_id = :user_id
              AND d.user_id = :user_id
              AND d.status = 'READY'
              {doc_filter}
              AND to_tsvector('english', c.content) @@ plainto_tsquery('english', :query)
            ORDER BY score DESC
            LIMIT :limit
        )
        SELECT * FROM vec
        UNION ALL
        SELECT * FROM kw
        """
    )
    params: dict[str, Any] = {
        "user_id": user_id,
        "query_vec": vector_literal,
        "query": question,
        "limit": limit,
    }
    if document_id is not None:
        params["document_id"] = document_id

    rows = db.execute(sql, params).mappings().all()
    vec_results: list[RetrievedChunk] = []
    kw_results: list[RetrievedChunk] = []
    for row in rows:
        score = float(row["score"])
        if row["src"] == "vec":
            vec_results.append(
                RetrievedChunk(
                    chunk_id=int(row["chunk_id"]),
                    document_id=int(row["document_id"]),
                    document_name=str(row["document_name"]),
                    page_number=int(row["page_number"]),
                    content=str(row["content"]),
                    vector_score=score,
                    combined_score=score,
                )
            )
        else:
            kw_results.append(
                RetrievedChunk(
                    chunk_id=int(row["chunk_id"]),
                    document_id=int(row["document_id"]),
                    document_name=str(row["document_name"]),
                    page_number=int(row["page_number"]),
                    content=str(row["content"]),
                    keyword_score=score,
                    combined_score=score,
                )
            )
    return vec_results, kw_results


def _load_user_chunks_python(
    db: Session,
    user_id: int,
    document_id: int | None = None,
) -> list[tuple[Chunk, str]]:
    stmt = (
        select(Chunk, Document.filename)
        .join(Document, Document.id == Chunk.document_id)
        .where(
            Chunk.user_id == user_id,
            Document.user_id == user_id,
            Document.status == "READY",
        )
    )
    if document_id is not None:
        stmt = stmt.where(Chunk.document_id == document_id)
    return [(row[0], str(row[1])) for row in db.execute(stmt).all()]


def reciprocal_rank_fusion(
    vector_results: list[RetrievedChunk],
    keyword_results: list[RetrievedChunk],
    rrf_k: int = 60,
) -> list[RetrievedChunk]:
    """Combine vector and keyword rankings using Reciprocal Rank Fusion (RRF)."""
    merged: dict[int, RetrievedChunk] = {}
    rrf_scores: dict[int, float] = {}

    for rank, item in enumerate(vector_results, start=1):
        merged[item.chunk_id] = RetrievedChunk(
            chunk_id=item.chunk_id,
            document_id=item.document_id,
            document_name=item.document_name,
            page_number=item.page_number,
            content=item.content,
            vector_score=item.vector_score,
            keyword_score=item.keyword_score,
        )
        rrf_scores[item.chunk_id] = rrf_scores.get(item.chunk_id, 0.0) + 1.0 / (rrf_k + rank)

    for rank, item in enumerate(keyword_results, start=1):
        if item.chunk_id not in merged:
            merged[item.chunk_id] = RetrievedChunk(
                chunk_id=item.chunk_id,
                document_id=item.document_id,
                document_name=item.document_name,
                page_number=item.page_number,
                content=item.content,
                vector_score=item.vector_score,
                keyword_score=item.keyword_score,
            )
        else:
            merged[item.chunk_id].keyword_score = max(
                merged[item.chunk_id].keyword_score, item.keyword_score
            )
        rrf_scores[item.chunk_id] = rrf_scores.get(item.chunk_id, 0.0) + 1.0 / (rrf_k + rank)

    fused: list[RetrievedChunk] = []
    for chunk_id, chunk in merged.items():
        chunk.combined_score = rrf_scores[chunk_id]
        fused.append(chunk)
    fused.sort(key=lambda item: item.combined_score, reverse=True)
    return fused


def rerank_chunks(
    question: str,
    candidates: list[RetrievedChunk],
    top_k: int,
    backend: str = "lexical",
    cross_encoder_model: str = "cross-encoder/ms-marco-MiniLM-L-6-v2",
) -> list[RetrievedChunk]:
    """Rerank top candidate chunks down to top_k."""
    if not candidates:
        return []

    if backend == "cross_encoder":
        try:
            from sentence_transformers import CrossEncoder

            model = CrossEncoder(cross_encoder_model)
            pairs = [(question, item.content) for item in candidates]
            scores = model.predict(pairs)
            for item, score in zip(candidates, scores, strict=True):
                item.combined_score = float(score)
            return sorted(candidates, key=lambda item: item.combined_score, reverse=True)[:top_k]
        except (ImportError, OSError, RuntimeError) as exc:
            logger.warning("Cross-encoder reranker unavailable (%s); falling back to lexical reranker.", exc)

    reranked: list[RetrievedChunk] = []
    for item in candidates:
        lexical = _keyword_score_python(question, item.content)
        item.keyword_score = max(item.keyword_score, lexical)
        item.combined_score = 0.55 * item.vector_score + 0.45 * lexical
        reranked.append(item)

    reranked.sort(key=lambda item: item.combined_score, reverse=True)
    return reranked[:top_k]


def retrieve_document_overview_chunks(
    db: Session,
    user_id: int,
    document_id: int | None = None,
    max_chunks: int = 12,
) -> list[RetrievedChunk]:
    """Return evenly sampled chunks across all pages in page order for document-wide summaries."""
    stmt = (
        select(Chunk, Document.filename)
        .join(Document, Document.id == Chunk.document_id)
        .where(
            Chunk.user_id == user_id,
            Document.user_id == user_id,
            Document.status == "READY",
        )
        .order_by(Chunk.document_id.asc(), Chunk.page_number.asc(), Chunk.id.asc())
    )
    if document_id is not None:
        stmt = stmt.where(Chunk.document_id == document_id)

    rows = db.execute(stmt).all()
    if not rows or max_chunks < 1:
        return []

    total = len(rows)
    if total <= max_chunks or max_chunks == 1:
        selected = rows[:max_chunks]
    else:
        indices = [round(i * (total - 1) / (max_chunks - 1)) for i in range(max_chunks)]
        selected = [rows[idx] for idx in dict.fromkeys(indices)]

    return [
        RetrievedChunk(
            chunk_id=chunk.id,
            document_id=chunk.document_id,
            document_name=str(filename),
            page_number=chunk.page_number,
            content=chunk.content,
            vector_score=1.0,
            keyword_score=1.0,
            combined_score=1.0,
        )
        for chunk, filename in selected
    ]


def retrieve_relevant_chunks(
    db: Session,
    user_id: int,
    question: str,
    embedding_provider: EmbeddingProvider | None = None,
    document_id: int | None = None,
    top_k: int | None = None,
    candidate_k: int | None = None,
    enable_hybrid: bool | None = None,
    enable_reranking: bool | None = None,
    min_similarity_threshold: float | None = None,
    settings: Settings | None = None,
    allow_overview: bool = True,
) -> tuple[list[RetrievedChunk], bool]:
    """
    Retrieve top-k grounded chunks strictly scoped to user_id.
    Returns (chunks, is_grounded).
    """
    cfg = settings or get_settings()
    final_top_k = top_k if top_k is not None else cfg.retrieval_top_k
    cand_k = candidate_k if candidate_k is not None else cfg.retrieval_candidate_k
    use_hybrid = enable_hybrid if enable_hybrid is not None else cfg.enable_hybrid_search
    use_rerank = enable_reranking if enable_reranking is not None else cfg.enable_reranking
    threshold = (
        min_similarity_threshold
        if min_similarity_threshold is not None
        else cfg.min_similarity_threshold
    )

    if allow_overview and is_broad_document_query(question):
        overview_chunks = retrieve_document_overview_chunks(
            db=db,
            user_id=user_id,
            document_id=document_id,
            max_chunks=max(final_top_k, 12),
        )
        if overview_chunks:
            return overview_chunks, True
        return [], False

    provider = embedding_provider or build_embedding_provider(cfg)
    query_embedding = provider.embed_query(question)

    dialect_name = db.get_bind().dialect.name
    if dialect_name == "postgresql":
        if use_hybrid:
            vector_candidates, keyword_candidates = _hybrid_search_postgres(
                db=db,
                user_id=user_id,
                query_embedding=query_embedding,
                question=question,
                limit=cand_k,
                document_id=document_id,
            )
        else:
            vector_candidates = _vector_search_postgres(
                db=db,
                user_id=user_id,
                query_embedding=query_embedding,
                limit=cand_k,
                document_id=document_id,
            )
            keyword_candidates = []
    else:
        rows = _load_user_chunks_python(db=db, user_id=user_id, document_id=document_id)
        if not rows:
            return [], False

        scored_vector: list[RetrievedChunk] = []
        scored_keyword: list[RetrievedChunk] = []
        for chunk, filename in rows:
            v_score = cosine_similarity(query_embedding, chunk.embedding)
            k_score = _keyword_score_python(question, chunk.content) if use_hybrid else 0.0
            scored_vector.append(
                RetrievedChunk(
                    chunk_id=chunk.id,
                    document_id=chunk.document_id,
                    document_name=filename,
                    page_number=chunk.page_number,
                    content=chunk.content,
                    vector_score=v_score,
                    keyword_score=k_score,
                    combined_score=v_score,
                )
            )
            if use_hybrid and k_score > 0.0:
                scored_keyword.append(
                    RetrievedChunk(
                        chunk_id=chunk.id,
                        document_id=chunk.document_id,
                        document_name=filename,
                        page_number=chunk.page_number,
                        content=chunk.content,
                        vector_score=v_score,
                        keyword_score=k_score,
                        combined_score=k_score,
                    )
                )

        scored_vector.sort(key=lambda item: item.vector_score, reverse=True)
        vector_candidates = scored_vector[:cand_k]
        scored_keyword.sort(key=lambda item: item.keyword_score, reverse=True)
        keyword_candidates = scored_keyword[:cand_k]

    if not vector_candidates and not keyword_candidates:
        return [], False

    if use_hybrid and keyword_candidates:
        candidates = reciprocal_rank_fusion(vector_candidates, keyword_candidates)[:cand_k]
    else:
        candidates = vector_candidates[:cand_k]

    if use_rerank:
        top_chunks = rerank_chunks(
            question=question,
            candidates=candidates,
            top_k=final_top_k,
            backend=cfg.reranker_backend,
            cross_encoder_model=cfg.cross_encoder_model,
        )
    else:
        top_chunks = candidates[:final_top_k]

    best_vector = max((c.vector_score for c in top_chunks), default=0.0)
    best_keyword = max((c.keyword_score for c in top_chunks), default=0.0)
    is_grounded = best_vector >= threshold or (use_hybrid and best_keyword >= 0.45)

    if not is_grounded:
        return [], False
    return top_chunks, True
