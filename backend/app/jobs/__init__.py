"""Standalone scheduled-job entrypoints.

These replace the Celery Beat schedule. Each module is runnable with
`python -m app.jobs.<name>` and reuses the same async logic the Celery
tasks wrapped, so there is no duplicate business logic. A scheduler
(Render Cron Jobs; see render.yaml) invokes them on a timetable instead
of a long-running worker plus Redis broker.
"""
