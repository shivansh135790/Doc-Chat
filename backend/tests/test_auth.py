from __future__ import annotations

from fastapi.testclient import TestClient


def test_signup_login_and_protected_access(client: TestClient) -> None:
    signup = client.post(
        "/auth/signup",
        json={"email": "Alice@Example.com", "password": "strongpassword1"},
    )
    assert signup.status_code == 201
    body = signup.json()
    assert "access_token" in body
    assert body["token_type"] == "bearer"

    # Duplicate email (case-insensitive) should fail with 409.
    dup = client.post(
        "/auth/signup",
        json={"email": "alice@example.com", "password": "strongpassword1"},
    )
    assert dup.status_code == 409

    # Valid login returns a bearer token.
    login = client.post(
        "/auth/login",
        json={"email": "alice@example.com", "password": "strongpassword1"},
    )
    assert login.status_code == 200
    token = login.json()["access_token"]

    # Protected route works with token.
    docs = client.get("/documents", headers={"Authorization": f"Bearer {token}"})
    assert docs.status_code == 200
    assert docs.json() == []


def test_login_invalid_credentials_and_unauthenticated_rejection(client: TestClient) -> None:
    client.post(
        "/auth/signup",
        json={"email": "bob@example.com", "password": "strongpassword1"},
    )

    bad_pw = client.post(
        "/auth/login",
        json={"email": "bob@example.com", "password": "wrongpassword"},
    )
    assert bad_pw.status_code == 401

    no_token = client.get("/documents")
    assert no_token.status_code == 401

    bad_token = client.get("/documents", headers={"Authorization": "Bearer not-a-real-jwt"})
    assert bad_token.status_code == 401
