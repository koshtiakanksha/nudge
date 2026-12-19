"""
Central application configuration.

Every external integration has a corresponding `*_configured` property.
When credentials are missing, the relevant service falls back to mock
behavior so the app remains runnable locally.
"""
from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        extra="ignore",
    )

    # App
    environment: str = "development"
    debug: bool = True
    secret_key: str = "dev-secret-change-me"
    api_v1_prefix: str = "/api/v1"
    allowed_origins: str = (
        "http://localhost:3000,"
        "http://localhost:3001,"
        "http://localhost:3002,"
        "http://127.0.0.1:3000,"
        "http://127.0.0.1:3001,"
        "http://127.0.0.1:3002"
    )

    # Supabase / authentication
    supabase_url: str = ""

    # Modern Supabase API keys
    supabase_publishable_key: str = ""
    supabase_secret_key: str = ""

    # Legacy Supabase keys, retained temporarily for compatibility
    supabase_anon_key: str = ""
    supabase_service_role_key: str = ""
    supabase_jwt_secret: str = ""

    # PostgreSQL
    database_url: str = (
        "postgresql+asyncpg://postgres:postgres@localhost:5432/nudge"
    )
    sync_database_url: str = (
        "postgresql://postgres:postgres@localhost:5432/nudge"
    )

    # Encryption
    token_encryption_key: str = ""

    # Plaid
    plaid_client_id: str = ""
    plaid_secret: str = ""
    plaid_env: str = "sandbox"
    plaid_products: str = "transactions"
    plaid_country_codes: str = "US"

    # Redis / Celery
    redis_url: str = "redis://localhost:6379/0"
    celery_broker_url: str = "redis://localhost:6379/1"
    celery_result_backend: str = "redis://localhost:6379/2"

    # Claude
    anthropic_api_key: str = ""
    claude_model: str = "claude-sonnet-4-6"

    # AI safety controls
    # Kill switch: when false, every Claude call short-circuits to the
    # deterministic mock path instead of hitting the API.
    ai_enabled: bool = True
    # Global cap on estimated Claude spend per UTC day, across all users.
    # Once exceeded, further calls fall back to mock until the next day.
    ai_daily_cost_limit_usd: float = 10.0
    # Per-user daily caps on AI-backed actions.
    ai_user_daily_chat_limit: int = 30
    ai_user_daily_upload_limit: int = 10

    # Rate limiting (slowapi, per client IP)
    rate_limit_default: str = "120/minute"
    rate_limit_chat: str = "20/minute"
    rate_limit_upload: str = "10/minute"

    # Price intelligence
    camelcamelcamel_api_key: str = ""
    scraper_user_agent: str = "Mozilla/5.0 (NudgeBot/1.0)"

    # Deals
    google_places_api_key: str = ""
    yelp_fusion_api_key: str = ""
    flipp_api_key: str = ""
    eventbrite_api_token: str = ""

    # Inflation
    bls_api_key: str = ""

    # Investments
    alpha_vantage_api_key: str = ""

    # Email
    sendgrid_api_key: str = ""
    email_from: str = "nudge@example.com"

    # Web push
    vapid_public_key: str = ""
    vapid_private_key: str = ""

    # Monitoring
    sentry_dsn: str = ""

    @property
    def cors_origins(self) -> list[str]:
        return [
            origin.strip()
            for origin in self.allowed_origins.split(",")
            if origin.strip()
        ]

    # Integration status
    @property
    def plaid_configured(self) -> bool:
        return bool(
            self.plaid_client_id
            and self.plaid_secret
        )

    @property
    def claude_configured(self) -> bool:
        return bool(self.anthropic_api_key)

    @property
    def supabase_configured(self) -> bool:
        """Whether Supabase authentication can be used."""
        return bool(
            self.supabase_url
            or self.supabase_jwt_secret
        )

    @property
    def supabase_admin_configured(self) -> bool:
        """Whether server-side Supabase administrative access is available."""
        return bool(
            self.supabase_url
            and (
                self.supabase_secret_key
                or self.supabase_service_role_key
            )
        )

    @property
    def places_configured(self) -> bool:
        return bool(self.google_places_api_key)

    @property
    def yelp_configured(self) -> bool:
        return bool(self.yelp_fusion_api_key)

    @property
    def eventbrite_configured(self) -> bool:
        return bool(self.eventbrite_api_token)

    @property
    def flipp_configured(self) -> bool:
        return bool(self.flipp_api_key)

    @property
    def camel_configured(self) -> bool:
        return bool(self.camelcamelcamel_api_key)

    @property
    def sendgrid_configured(self) -> bool:
        return bool(self.sendgrid_api_key)

    def validate_production(self) -> None:
        """Refuse to run with an unsafe configuration in production.

        When ``ENVIRONMENT=production`` the server must fail closed: if any
        of the guarantees below is missing, a misconfigured deploy could
        silently fall back to development behavior (for example the shared
        dev user in ``app/core/security.py``) and expose every user's data
        in one shared account. This is called at startup; see ``main.py``.

        Raises:
            RuntimeError: listing every misconfiguration found, so the
                operator can fix them in one pass.
        """
        if self.environment != "production":
            return

        problems: list[str] = []

        # SUPABASE_URL must be set so the dev-user fallback in
        # get_current_user can never run in production.
        if not self.supabase_url:
            problems.append(
                "SUPABASE_URL must be set (otherwise authentication falls "
                "back to a single shared development user)"
            )

        # TOKEN_ENCRYPTION_KEY must be set so Plaid tokens are never stored
        # as plaintext:: values.
        if not self.token_encryption_key:
            problems.append(
                "TOKEN_ENCRYPTION_KEY must be set (otherwise secrets are "
                "stored as plaintext)"
            )

        # The default development secret must never reach production.
        if self.secret_key == "dev-secret-change-me":
            problems.append(
                "SECRET_KEY must not be the default 'dev-secret-change-me'"
            )

        # Debug mode leaks internals and must be off in production.
        if self.debug:
            problems.append("DEBUG must be false")

        # Localhost origins in production CORS indicate a misconfigured or
        # copied-over development setting.
        localhost_origins = [
            origin
            for origin in self.cors_origins
            if "localhost" in origin or "127.0.0.1" in origin
        ]
        if localhost_origins:
            problems.append(
                "ALLOWED_ORIGINS must not contain localhost entries: "
                + ", ".join(localhost_origins)
            )

        if problems:
            raise RuntimeError(
                "Refusing to start in production with an unsafe "
                "configuration:\n- " + "\n- ".join(problems)
            )


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()