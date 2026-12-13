from __future__ import annotations

from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.documents.ingestion import PageText, chunk_pages, validate_pdf_bytes
from app.models import Chunk
from tests.conftest import make_pdf_bytes, signup_and_headers


def test_chunk_pages_preserves_page_number_and_overlap() -> None:
    long_text = " ".join(f"word{i}" for i in range(600))
    pages = [PageText(page_number=1, text=long_text), PageText(page_number=2, text="short page two")]
    chunks = chunk_pages(pages, chunk_size_tokens=200, chunk_overlap_tokens=40)

    page1_chunks = [c for c in chunks if c.page_number == 1]
    page2_chunks = [c for c in chunks if c.page_number == 2]
    assert len(page1_chunks) >= 4
    assert len(page2_chunks) == 1
    assert page2_chunks[0].content == "short page two"

    # Verify consecutive chunks on page 1 overlap.
    first_words = set(page1_chunks[0].content.split())
    second_words = set(page1_chunks[1].content.split())
    assert len(first_words & second_words) > 0


def test_upload_list_delete_and_user_isolation(client: TestClient, db_session: Session) -> None:
    headers_a = signup_and_headers(client, "usera@example.com")
    headers_b = signup_and_headers(client, "userb@example.com")

    pdf_bytes = make_pdf_bytes(
        [
            "Page one explains the quarterly revenue target of 4.2 million dollars.",
            "Page two covers the engineering roadmap for PostgreSQL pgvector indexing.",
        ]
    )
    upload = client.post(
        "/documents/upload",
        headers=headers_a,
        files={"file": ("quarterly_report.pdf", pdf_bytes, "application/pdf")},
    )
    assert upload.status_code == 201, upload.text
    doc = upload.json()
    assert doc["filename"] == "quarterly_report.pdf"
    assert doc["page_count"] == 2
    assert doc["status"] == "READY"

    chunk_count = db_session.scalar(select(func.count(Chunk.id)).where(Chunk.document_id == doc["id"]))
    assert chunk_count == 2

    # User A sees the document; User B does not.
    assert len(client.get("/documents", headers=headers_a).json()) == 1
    assert client.get("/documents", headers=headers_b).json() == []

    # User B cannot delete User A's document.
    forbidden_del = client.delete(f"/documents/{doc['id']}", headers=headers_b)
    assert forbidden_del.status_code == 404

    # User A deletes the document and chunks cascade-delete.
    ok_del = client.delete(f"/documents/{doc['id']}", headers=headers_a)
    assert ok_del.status_code == 204
    assert client.get("/documents", headers=headers_a).json() == []
    remaining_chunks = db_session.scalar(select(func.count(Chunk.id)).where(Chunk.document_id == doc["id"]))
    assert remaining_chunks == 0


def test_invalid_scanned_and_oversized_pdf_rejected(client: TestClient) -> None:
    headers = signup_and_headers(client, "validator@example.com")

    # Non-PDF file rejected.
    non_pdf = client.post(
        "/documents/upload",
        headers=headers,
        files={"file": ("notes.txt", b"hello world", "text/plain")},
    )
    assert non_pdf.status_code == 400

    # Empty PDF bytes rejected.
    empty = client.post(
        "/documents/upload",
        headers=headers,
        files={"file": ("empty.pdf", b"", "application/pdf")},
    )
    assert empty.status_code == 400

    # Scanned / blank PDF with no text rejected.
    scanned_pdf = make_pdf_bytes(["", "   "])
    scanned = client.post(
        "/documents/upload",
        headers=headers,
        files={"file": ("scanned.pdf", scanned_pdf, "application/pdf")},
    )
    assert scanned.status_code == 400
    assert "extractable text" in scanned.json()["detail"].lower()

    # Oversized validation check.
    try:
        validate_pdf_bytes("huge.pdf", b"%PDF-1.7" + b"0" * 100, max_size_bytes=50)
        raise AssertionError("Expected IngestionError for oversized PDF")
    except ValueError as exc:
        assert "limit" in str(exc).lower()
