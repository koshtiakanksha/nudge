"""ChatRequest message length cap (Phase 1, item 3)."""
import pytest
from pydantic import ValidationError

from app.schemas.misc import CHAT_MESSAGE_MAX_LENGTH, ChatRequest


def test_normal_message_is_accepted():
    req = ChatRequest(message="How much can I spend this week?")
    assert req.message


def test_empty_message_is_rejected():
    with pytest.raises(ValidationError):
        ChatRequest(message="")


def test_message_at_the_limit_is_accepted():
    ChatRequest(message="x" * CHAT_MESSAGE_MAX_LENGTH)


def test_message_over_the_limit_is_rejected():
    with pytest.raises(ValidationError):
        ChatRequest(message="x" * (CHAT_MESSAGE_MAX_LENGTH + 1))
