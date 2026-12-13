from __future__ import annotations

from pathlib import PurePath
from typing import Annotated

from fastapi import (
    APIRouter,
    Depends,
    File,
    HTTPException,
    Response,
    UploadFile,
    status,
)
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth.utils import get_current_user
from app.database import get_db
from app.documents.ingestion import IngestionError, ingest_pdf_document
from app.models import Document, User
from app.schemas import DocumentResponse
from app.services.cache import query_cache
from app.services.embeddings import EmbeddingProvider, get_embedding_provider

router = APIRouter(prefix="/documents", tags=["documents"])


@router.post("/upload", response_model=DocumentResponse, status_code=status.HTTP_201_CREATED)
async def upload_document(
    file: Annotated[UploadFile, File(...)],
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
    embedding_provider: Annotated[EmbeddingProvider, Depends(get_embedding_provider)],
) -> Document:
    raw_name = file.filename or "document.pdf"
    safe_filename = PurePath(raw_name).name or "document.pdf"
    content = await file.read()

    try:
        document = ingest_pdf_document(
            db=db,
            user_id=current_user.id,
            filename=safe_filename,
            content=content,
            embedding_provider=embedding_provider,
        )
    except IngestionError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc

    query_cache.invalidate_user(current_user.id)
    return document


@router.get("", response_model=list[DocumentResponse])
def list_documents(
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
) -> list[Document]:
    stmt = (
        select(Document)
        .where(Document.user_id == current_user.id)
        .order_by(Document.created_at.desc(), Document.id.desc())
    )
    return list(db.scalars(stmt).all())


@router.delete("/{document_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_document(
    document_id: int,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
) -> Response:
    document = db.scalar(
        select(Document).where(
            Document.id == document_id,
            Document.user_id == current_user.id,
        )
    )
    if document is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Document not found.",
        )

    db.delete(document)
    db.commit()
    query_cache.invalidate_user(current_user.id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
