"""Weekly pulse email.

Run with: python -m app.jobs.weekly_pulse
Scheduled via Render Cron (see render.yaml). Reuses the same logic the
Celery task wrapped. No-op (prints a mock line per user) until
SENDGRID_API_KEY is configured.
"""
from app.tasks.async_bridge import run_async
from app.tasks.notification_tasks import _send_weekly_pulse_emails


def main() -> None:
    result = run_async(_send_weekly_pulse_emails)
    print(f"[weekly_pulse] done: {result}")


if __name__ == "__main__":
    main()
