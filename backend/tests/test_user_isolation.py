"""Multi-user data isolation tests (Phase 1, item 2).

Two users (Alice and Bob) each own a full set of rows. Every endpoint
must return only the caller's data. These run against real Postgres via
TEST_DATABASE_URL; they skip when it is unset. See tests/conftest.py.

The guard against leaks is simple: every one of Bob's rows is tagged with
the string "bob", so if any of Alice's responses contains "bob" (or vice
versa), a row crossed the user boundary.
"""
import json

import pytest

from tests.conftest import requires_db

pytestmark = [requires_db, pytest.mark.asyncio]


def _as(client, user: str, method: str, url: str, **kwargs):
    headers = kwargs.pop("headers", {})
    headers["X-Test-User"] = user
    return client.request(method, url, headers=headers, **kwargs)


def _body_text(response) -> str:
    return response.text


# Read endpoints that list or summarize a user's own data. Each must
# succeed and must never mention the other user's tag.
LIST_ENDPOINTS = [
    ("GET", "/api/v1/transactions"),
    ("GET", "/api/v1/transactions/export"),
    ("GET", "/api/v1/statements"),
    ("GET", "/api/v1/budgets/current"),
    ("GET", "/api/v1/chat/history"),
    ("GET", "/api/v1/anomalies"),
    ("GET", "/api/v1/affordability/today"),
    ("GET", "/api/v1/dashboard/summary"),
]


@pytest.mark.parametrize(("method", "url"), LIST_ENDPOINTS)
def test_alice_never_sees_bobs_data(isolation_client, method, url):
    resp = _as(isolation_client, "a", method, url)
    assert resp.status_code in (200, 404), (url, resp.status_code, resp.text)
    assert "bob" not in _body_text(resp).lower(), (
        f"{url} leaked Bob's data into Alice's response"
    )


@pytest.mark.parametrize(("method", "url"), LIST_ENDPOINTS)
def test_bob_never_sees_alices_data(isolation_client, method, url):
    resp = _as(isolation_client, "b", method, url)
    assert resp.status_code in (200, 404), (url, resp.status_code, resp.text)
    assert "alice" not in _body_text(resp).lower(), (
        f"{url} leaked Alice's data into Bob's response"
    )


def test_each_user_sees_exactly_one_transaction(isolation_client):
    a = _as(isolation_client, "a", "GET", "/api/v1/transactions").json()
    b = _as(isolation_client, "b", "GET", "/api/v1/transactions").json()

    assert a["total"] == 1
    assert b["total"] == 1
    assert a["items"][0]["merchant_name"] == "alice-merchant"
    assert b["items"][0]["merchant_name"] == "bob-merchant"


def test_chat_history_is_per_user(isolation_client):
    a = _as(isolation_client, "a", "GET", "/api/v1/chat/history").json()
    b = _as(isolation_client, "b", "GET", "/api/v1/chat/history").json()

    assert len(a) == 1 and "alice" in a[0]["content"].lower()
    assert len(b) == 1 and "bob" in b[0]["content"].lower()
    assert "bob" not in json.dumps(a).lower()
    assert "alice" not in json.dumps(b).lower()


def test_statements_are_per_user(isolation_client):
    a = _as(isolation_client, "a", "GET", "/api/v1/statements").json()
    b = _as(isolation_client, "b", "GET", "/api/v1/statements").json()

    assert len(a) == 1 and a[0]["file_name"] == "alice-statement.pdf"
    assert len(b) == 1 and b[0]["file_name"] == "bob-statement.pdf"


def test_alice_cannot_fetch_bobs_statement_by_id(isolation_client):
    bob_statements = _as(isolation_client, "b", "GET", "/api/v1/statements").json()
    bob_statement_id = bob_statements[0]["id"]

    # Alice asks for Bob's statement by its real id: must 404, not return it.
    resp = _as(
        isolation_client, "a", "GET", f"/api/v1/statements/{bob_statement_id}"
    )
    assert resp.status_code == 404, resp.text
    assert "bob" not in resp.text.lower()


def test_alice_cannot_patch_bobs_transaction(isolation_client):
    bob_txns = _as(isolation_client, "b", "GET", "/api/v1/transactions").json()
    bob_txn_id = bob_txns["items"][0]["id"]

    # Alice tries to modify Bob's transaction by id: must 404.
    resp = _as(
        isolation_client,
        "a",
        "PATCH",
        f"/api/v1/transactions/{bob_txn_id}",
        json={"nudge_category": "Hacked"},
    )
    assert resp.status_code == 404, resp.text

    # Confirm Bob's row is unchanged.
    after = _as(isolation_client, "b", "GET", "/api/v1/transactions").json()
    assert after["items"][0]["nudge_category"] == "Dining"
