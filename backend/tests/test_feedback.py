from __future__ import annotations

from fastapi.testclient import TestClient


def test_submit_feedback_and_support(client: TestClient) -> None:
    fb_resp = client.post(
        "/feedback",
        json={
            "kind": "feedback",
            "email": "User@Example.com",
            "message": "The PDF summary and citation cards work really well.",
            "rating": 5,
        },
    )
    assert fb_resp.status_code == 201, fb_resp.text
    fb_body = fb_resp.json()
    assert fb_body["kind"] == "feedback"
    assert fb_body["status"] == "received"
    assert fb_body["id"] >= 1

    support_resp = client.post(
        "/feedback",
        json={
            "kind": "support",
            "email": "help@example.com",
            "message": "How do I upload a PDF larger than 20 MB?",
        },
    )
    assert support_resp.status_code == 201, support_resp.text
    support_body = support_resp.json()
    assert support_body["kind"] == "support"
    assert support_body["status"] == "received"


def test_submit_feedback_rejects_short_or_blank_message(client: TestClient) -> None:
    short_resp = client.post(
        "/feedback",
        json={"kind": "feedback", "message": "hi"},
    )
    assert short_resp.status_code == 422

    blank_resp = client.post(
        "/feedback",
        json={"kind": "support", "message": "     "},
    )
    assert blank_resp.status_code == 422
