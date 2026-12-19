"""Tests for the production startup safety check (Phase 1, item 1).

``Settings.validate_production`` must refuse to start the server when
``ENVIRONMENT=production`` and any security guarantee is missing. This is
the check that prevents a misconfigured deploy from falling back to the
shared development user and putting every user in one account.
"""
import pytest

from app.core.config import Settings


def _safe_production_kwargs() -> dict:
    """A production config that satisfies every guarantee."""
    return {
        "environment": "production",
        "debug": False,
        "secret_key": "a-real-random-secret",
        "supabase_url": "https://project.supabase.co",
        "token_encryption_key": "a-real-fernet-key",
        "allowed_origins": "https://nudge.app",
    }


def test_safe_production_config_passes():
    settings = Settings(**_safe_production_kwargs())
    # Should not raise.
    settings.validate_production()


def test_non_production_is_a_no_op():
    # The insecure defaults are fine outside production.
    settings = Settings(
        environment="development",
        debug=True,
        secret_key="dev-secret-change-me",
        allowed_origins="http://localhost:3000",
    )
    settings.validate_production()


@pytest.mark.parametrize(
    ("override", "expected_fragment"),
    [
        ({"supabase_url": ""}, "SUPABASE_URL"),
        ({"token_encryption_key": ""}, "TOKEN_ENCRYPTION_KEY"),
        ({"secret_key": "dev-secret-change-me"}, "SECRET_KEY"),
        ({"debug": True}, "DEBUG"),
        (
            {"allowed_origins": "https://nudge.app,http://localhost:3000"},
            "localhost",
        ),
        (
            {"allowed_origins": "https://nudge.app,http://127.0.0.1:3000"},
            "localhost",
        ),
    ],
)
def test_each_missing_guarantee_refuses_to_start(override, expected_fragment):
    kwargs = _safe_production_kwargs()
    kwargs.update(override)
    settings = Settings(**kwargs)

    with pytest.raises(RuntimeError) as excinfo:
        settings.validate_production()

    assert expected_fragment in str(excinfo.value)


def test_all_problems_reported_together():
    settings = Settings(
        environment="production",
        debug=True,
        secret_key="dev-secret-change-me",
        supabase_url="",
        token_encryption_key="",
        allowed_origins="http://localhost:3000",
    )

    with pytest.raises(RuntimeError) as excinfo:
        settings.validate_production()

    message = str(excinfo.value)
    assert "SUPABASE_URL" in message
    assert "TOKEN_ENCRYPTION_KEY" in message
    assert "SECRET_KEY" in message
    assert "DEBUG" in message
    assert "localhost" in message
