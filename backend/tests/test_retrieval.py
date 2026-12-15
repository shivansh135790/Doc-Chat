from __future__ import annotations

from sqlalchemy.orm import Session

from app.auth.utils import hash_password
from app.chat.retrieval import is_broad_document_query, retrieve_relevant_chunks
from app.documents.ingestion import ingest_pdf_document
from app.models import User
from app.services.embeddings import LocalHashEmbeddingProvider
from tests.conftest import make_pdf_bytes


def test_retrieval_user_isolation_and_exact_page_ranking(db_session: Session) -> None:
    provider = LocalHashEmbeddingProvider(dim=256)

    user_a = User(email="a@test.local", hashed_password=hash_password("password123"))
    user_b = User(email="b@test.local", hashed_password=hash_password("password123"))
    db_session.add_all([user_a, user_b])
    db_session.commit()

    pdf_a = make_pdf_bytes(
        [
            "Employee onboarding checklist and laptop setup instructions.",
            "The annual parental leave policy grants sixteen weeks of fully paid leave.",
            "Office cafeteria hours are 8 AM to 3 PM Monday through Friday.",
        ]
    )
    pdf_b = make_pdf_bytes(
        [
            "User B secret acquisition blueprint codename Project Falcon.",
        ]
    )

    ingest_pdf_document(db_session, user_a.id, "handbook.pdf", pdf_a, embedding_provider=provider)
    ingest_pdf_document(db_session, user_b.id, "secret.pdf", pdf_b, embedding_provider=provider)

    # User A queries parental leave -> should hit page 2 of handbook.pdf.
    chunks, grounded = retrieve_relevant_chunks(
        db=db_session,
        user_id=user_a.id,
        question="How many weeks does the parental leave policy grant?",
        embedding_provider=provider,
        top_k=3,
    )
    assert grounded is True
    assert chunks[0].document_name == "handbook.pdf"
    assert chunks[0].page_number == 2

    # User A querying User B's secret gets zero matches / not grounded.
    leak_chunks, leak_grounded = retrieve_relevant_chunks(
        db=db_session,
        user_id=user_a.id,
        question="What is Project Falcon acquisition blueprint?",
        embedding_provider=provider,
        top_k=3,
    )
    assert leak_grounded is False
    assert leak_chunks == []


def test_broad_summary_query_spans_all_pages(db_session: Session) -> None:
    provider = LocalHashEmbeddingProvider(dim=256)
    user = User(email="summary@test.local", hashed_password=hash_password("password123"))
    db_session.add(user)
    db_session.commit()

    pdf_bytes = make_pdf_bytes(
        [
            "Page one introduces computer networks and switching fundamentals.",
            "Page two details circuit switching with dedicated end-to-end paths.",
            "Page three explains packet switching using statistical multiplexing.",
            "Page four summarizes virtual circuit identifiers and datagram routing.",
        ]
    )
    ingest_pdf_document(db_session, user.id, "networking.pdf", pdf_bytes, embedding_provider=provider)

    chunks, grounded = retrieve_relevant_chunks(
        db=db_session,
        user_id=user.id,
        question="Summarize this PDF and list all key points",
        embedding_provider=provider,
        top_k=5,
    )
    assert grounded is True
    assert [c.page_number for c in chunks] == [1, 2, 3, 4]

    offtopic_chunks, offtopic_grounded = retrieve_relevant_chunks(
        db=db_session,
        user_id=user.id,
        question="Who won the 2026 FIFA World Cup?",
        embedding_provider=provider,
        top_k=5,
    )
    assert offtopic_grounded is False
    assert offtopic_chunks == []


def test_casual_and_typo_overview_queries_and_followup_separation(
    db_session: Session,
) -> None:
    assert is_broad_document_query("tell about") is True
    assert is_broad_document_query("tell about there pdf") is True
    assert is_broad_document_query("tell about there pdf", has_history=True) is True
    assert is_broad_document_query("explain pdf") is True
    assert is_broad_document_query("whats in here") is True
    assert is_broad_document_query("important questions") is True
    assert is_broad_document_query("Explain more about it", has_history=True) is False
    assert (
        is_broad_document_query("What is the recipe for chocolate lava cake?") is False
    )

    provider = LocalHashEmbeddingProvider(dim=256)
    user = User(email="casual-overview@test.local", hashed_password=hash_password("password123"))
    db_session.add(user)
    db_session.commit()

    pdf_bytes = make_pdf_bytes(
        [
            "Page 1 covers circuit switching fundamentals.",
            "Page 2 explains datagram packet switching.",
            "Page 3 compares virtual-circuit delays.",
            "Page 4 summarizes crossbar switch fabrics.",
        ]
    )
    document = ingest_pdf_document(
        db_session,
        user.id,
        "module-notes.pdf",
        pdf_bytes,
        embedding_provider=provider,
    )

    chunks, grounded = retrieve_relevant_chunks(
        db=db_session,
        user_id=user.id,
        question="tell about there pdf",
        embedding_provider=provider,
        document_id=document.id,
        top_k=5,
    )
    assert grounded is True
    assert {chunk.page_number for chunk in chunks} == {1, 2, 3, 4}

