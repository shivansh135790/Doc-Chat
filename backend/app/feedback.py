from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Feedback
from app.schemas import FeedbackRequest, FeedbackResponse

router = APIRouter(prefix="/feedback", tags=["feedback"])


@router.post("", response_model=FeedbackResponse, status_code=status.HTTP_201_CREATED)
def submit_feedback(
    payload: FeedbackRequest,
    db: Annotated[Session, Depends(get_db)],
) -> FeedbackResponse:
    cleaned_message = payload.message.strip()
    if len(cleaned_message) < 5:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Message must contain at least 5 non-whitespace characters.",
        )

    normalized_email = str(payload.email).strip().lower() if payload.email else None
    row = Feedback(
        kind=payload.kind,
        email=normalized_email,
        message=cleaned_message,
        rating=payload.rating,
    )
    db.add(row)
    db.commit()
    db.refresh(row)

    return FeedbackResponse(
        id=row.id,
        kind=row.kind,
        status="received",
        created_at=row.created_at,
    )
