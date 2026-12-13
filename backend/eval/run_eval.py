"""Evaluate DocChat retrieval hit rate @ top-k across vector-only, hybrid, and hybrid+rerank."""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

# Allow running directly as `python eval/run_eval.py` from backend/.
BACKEND_ROOT = Path(__file__).resolve().parent.parent
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.auth.utils import hash_password
from app.chat.retrieval import retrieve_relevant_chunks
from app.database import Base
from app.documents.ingestion import PageText, chunk_pages
from app.models import Chunk, Document, User
from app.services.embeddings import LocalHashEmbeddingProvider


def evaluate_config(
    data: dict[str, Any],
    *,
    chunk_size_tokens: int = 500,
    chunk_overlap_tokens: int = 75,
    enable_hybrid: bool = False,
    enable_reranking: bool = False,
    top_k: int = 5,
) -> dict[str, float]:
    engine = create_engine("sqlite:///:memory:", connect_args={"check_same_thread": False})
    Base.metadata.create_all(bind=engine)
    Session = sessionmaker(bind=engine)
    provider = LocalHashEmbeddingProvider(dim=256)

    with Session() as db:
        user = User(email="eval@docchat.local", hashed_password=hash_password("eval-password-123"))
        db.add(user)
        db.flush()

        for doc_spec in data["corpus"]:
            pages = [
                PageText(page_number=int(p["page_number"]), text=str(p["text"]))
                for p in doc_spec["pages"]
            ]
            chunks = chunk_pages(
                pages,
                chunk_size_tokens=chunk_size_tokens,
                chunk_overlap_tokens=chunk_overlap_tokens,
            )
            doc = Document(
                user_id=user.id,
                filename=str(doc_spec["filename"]),
                page_count=len(pages),
                status="READY",
            )
            db.add(doc)
            db.flush()

            vectors = provider.embed_texts([c.content for c in chunks])
            db.add_all(
                [
                    Chunk(
                        document_id=doc.id,
                        user_id=user.id,
                        page_number=chunk.page_number,
                        content=chunk.content,
                        embedding=vec,
                    )
                    for chunk, vec in zip(chunks, vectors, strict=True)
                ]
            )
        db.commit()

        questions = data["questions"]
        hits_at_1 = 0
        hits_at_k = 0
        reciprocal_ranks: list[float] = []

        for item in questions:
            expected_page = int(item["expected_page"])
            retrieved, _ = retrieve_relevant_chunks(
                db=db,
                user_id=user.id,
                question=str(item["question"]),
                embedding_provider=provider,
                top_k=top_k,
                candidate_k=20,
                enable_hybrid=enable_hybrid,
                enable_reranking=enable_reranking,
                min_similarity_threshold=0.0,
            )
            pages_found = [c.page_number for c in retrieved]
            if pages_found and pages_found[0] == expected_page:
                hits_at_1 += 1
            if expected_page in pages_found:
                hits_at_k += 1
                rank = pages_found.index(expected_page) + 1
                reciprocal_ranks.append(1.0 / rank)
            else:
                reciprocal_ranks.append(0.0)

        total = len(questions)
        return {
            "total": float(total),
            "hit_rate_at_1": round((hits_at_1 / total) * 100, 2) if total else 0.0,
            "hit_rate_at_k": round((hits_at_k / total) * 100, 2) if total else 0.0,
            "mrr": round(sum(reciprocal_ranks) / total, 4) if total else 0.0,
        }


def main() -> None:
    questions_path = Path(__file__).resolve().parent / "questions.json"
    data = json.loads(questions_path.read_text(encoding="utf-8"))

    modes = [
        ("Vector-only (top-5)", {"enable_hybrid": False, "enable_reranking": False}),
        ("Hybrid RRF (top-5)", {"enable_hybrid": True, "enable_reranking": False}),
        ("Hybrid + Rerank (top-5)", {"enable_hybrid": True, "enable_reranking": True}),
    ]

    print(f"DocChat Retrieval Evaluation ({len(data['questions'])} questions)")
    print("-" * 68)
    print(f"{'Configuration':<28} {'Hit@1':>10} {'Hit@5':>10} {'MRR':>10}")
    print("-" * 68)
    for label, kwargs in modes:
        metrics = evaluate_config(data, **kwargs)
        print(
            f"{label:<28} {metrics['hit_rate_at_1']:>9.2f}% "
            f"{metrics['hit_rate_at_k']:>9.2f}% {metrics['mrr']:>10.4f}"
        )


if __name__ == "__main__":
    main()
