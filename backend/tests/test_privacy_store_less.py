"""Store-less privacy measures (Phase 1, item 5):
account-number masking, raw_data trimming, and Sentry scrubbing.

These are pure/unit tests, no database needed.
"""
from app.core.privacy import mask_account_numbers
from app.main import _scrub_sentry_event
from app.services.statement_analysis_service import parse_statement_bytes


# --- masking ---
def test_masks_long_digit_run_keeping_last_four():
    assert mask_account_numbers("TRANSFER TO 123456789") == "TRANSFER TO \u2022\u2022\u20226789"


def test_leaves_short_numbers_alone():
    # Amounts, years and small ids should not be masked.
    assert mask_account_numbers("COFFEE 4.50 on 2027") == "COFFEE 4.50 on 2027"


def test_masks_multiple_runs():
    out = mask_account_numbers("ACCT 11112222 TO 99998888")
    assert "1111" not in out and "9999" not in out
    assert out.endswith("8888")


def test_none_and_empty_pass_through():
    assert mask_account_numbers(None) is None
    assert mask_account_numbers("") == ""


# --- raw_data trimmed + descriptions masked on parse ---
def test_parsed_transactions_store_no_raw_data_and_mask_numbers():
    csv_bytes = (
        b"date,description,amount\n"
        b"2027-01-05,TRANSFER TO 123456789,-50.00\n"
        b"2027-01-06,STARBUCKS,-4.50\n"
    )
    parsed = parse_statement_bytes("stmt.csv", csv_bytes, category_rules={})

    assert len(parsed) == 2
    for item in parsed:
        # The whole original row is no longer persisted.
        assert item.raw_data == {}

    transfer = next(p for p in parsed if "TRANSFER" in p.description)
    assert "123456789" not in transfer.description
    assert transfer.description.endswith("6789")
    assert "123456789" not in transfer.raw_description


# --- Sentry scrubbing ---
def test_scrub_removes_request_body_and_sensitive_headers():
    event = {
        "request": {
            "data": {"message": "I spent $4000 at the casino"},
            "cookies": {"session": "secret"},
            "headers": {
                "cookie": "session=secret",
                "authorization": "Bearer abc",
                "user-agent": "x",
            },
        }
    }
    scrubbed = _scrub_sentry_event(event, None)
    req = scrubbed["request"]
    assert "data" not in req
    assert "cookies" not in req
    assert "cookie" not in req["headers"]
    assert "authorization" not in req["headers"]
    assert req["headers"]["user-agent"] == "x"  # non-sensitive header kept


def test_scrub_removes_stackframe_locals():
    event = {
        "exception": {
            "values": [
                {"stacktrace": {"frames": [{"vars": {"amount": -4000, "desc": "casino"}}]}}
            ]
        }
    }
    scrubbed = _scrub_sentry_event(event, None)
    frame = scrubbed["exception"]["values"][0]["stacktrace"]["frames"][0]
    assert "vars" not in frame


def test_scrub_handles_event_without_request_or_exception():
    # Must not raise on a minimal event.
    assert _scrub_sentry_event({"level": "info"}, None) == {"level": "info"}
