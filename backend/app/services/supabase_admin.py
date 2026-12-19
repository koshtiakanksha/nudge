"""Server-side Supabase admin operations.

Only account deletion is needed today: removing the auth user so a deleted
account can't sign back in. Requires SUPABASE_URL plus a secret/service-role
key (see Settings.supabase_admin_configured). In local/mock mode, where
there is no real Supabase, deletion of the auth user is a no-op and the
app-database rows are still removed.
"""
import logging
from uuid import UUID

from app.core.config import settings

logger = logging.getLogger(__name__)


def delete_auth_user(user_id: UUID) -> bool:
    """Delete the Supabase auth user. Returns True if a delete was attempted
    and succeeded, False if skipped (not configured) or failed.

    Deliberately does not raise: the caller has already deleted the user's
    application data, and a failure here must not leave that half-done. A
    False result is logged so an orphaned auth user can be cleaned up.
    """
    if not settings.supabase_admin_configured:
        logger.info(
            "Supabase admin not configured; skipping auth-user deletion for %s",
            user_id,
        )
        return False

    service_key = settings.supabase_secret_key or settings.supabase_service_role_key

    try:
        from supabase import create_client

        client = create_client(settings.supabase_url, service_key)
        client.auth.admin.delete_user(str(user_id))
        return True
    except Exception:  # noqa: BLE001 - never let auth cleanup break deletion
        logger.exception("Failed to delete Supabase auth user %s", user_id)
        return False
