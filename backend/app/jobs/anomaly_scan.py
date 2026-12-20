"""Nightly anomaly scan.

Run with: python -m app.jobs.anomaly_scan
Scheduled via Render Cron (see render.yaml). Reuses the same logic the
Celery task wrapped.
"""
from app.tasks.ai_tasks import _scan_all_users_for_anomalies
from app.tasks.async_bridge import run_async


def main() -> None:
    result = run_async(_scan_all_users_for_anomalies)
    print(f"[anomaly_scan] done: {result}")


if __name__ == "__main__":
    main()
