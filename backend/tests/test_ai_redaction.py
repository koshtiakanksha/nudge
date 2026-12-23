"""Redaction before AI calls (Phase 1, item 7).

Verifies redact_for_ai masks numeric identifiers, and that ClaudeService
routes every outgoing message through redaction (so a merchant name or
chat message with an account/card number never reaches the provider).
"""
from app.core.privacy import redact_for_ai
from app.services.claude_service import ClaudeService


# --- redact_for_ai ---
def test_redacts_account_number_keeping_last_four():
    assert redact_for_ai("TRANSFER TO 123456789").endswith("6789")
    assert "123456789" not in redact_for_ai("TRANSFER TO 123456789")


def test_redacts_grouped_card_number():
    out = redact_for_ai("paid with 4111 1111 1111 1111")
    assert "4111 1111" not in out
    assert out.endswith("1111") or out.rstrip().endswith("1111")


def test_leaves_amounts_and_small_numbers_alone():
    assert redact_for_ai("STARBUCKS 4.50 x2") == "STARBUCKS 4.50 x2"


def test_none_passes_through():
    assert redact_for_ai(None) is None


# --- ClaudeService._create_message redacts before sending ---
class _FakeMessages:
    def __init__(self):
        self.captured = None

    def create(self, **kwargs):
        self.captured = kwargs

        class _Resp:
            content = [type("C", (), {"text": "ok"})()]

        return _Resp()


class _FakeClient:
    def __init__(self):
        self.messages = _FakeMessages()


def _service_with_fake_client():
    svc = ClaudeService.__new__(ClaudeService)  # bypass __init__/network
    svc.mock_mode = False
    svc.model = "test-model"
    svc.client = _FakeClient()
    return svc


def test_create_message_redacts_user_messages():
    svc = _service_with_fake_client()
    svc._create_message(
        max_tokens=10,
        messages=[{"role": "user", "content": "charge at 123456789 store"}],
    )
    sent = svc.client.messages.captured["messages"][0]["content"]
    assert "123456789" not in sent
    assert sent.endswith("store")


def test_create_message_redacts_system_prompt():
    svc = _service_with_fake_client()
    svc._create_message(
        max_tokens=10,
        system="context acct 987654321",
        messages=[{"role": "user", "content": "hi"}],
    )
    assert "987654321" not in svc.client.messages.captured["system"]


def test_create_message_sets_model():
    svc = _service_with_fake_client()
    svc._create_message(max_tokens=10, messages=[{"role": "user", "content": "hi"}])
    assert svc.client.messages.captured["model"] == "test-model"
