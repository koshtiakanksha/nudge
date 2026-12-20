#!/bin/sh
# Container startup: run database migrations, then launch the API server.
#
# Used as the Docker ENTRYPOINT so startup does not depend on how the
# platform passes a command string (an exec-form override would be looked
# up as a single binary name and fail). Render provides $PORT at runtime;
# default to 8000 for local `docker run`.
set -e

echo "Running database migrations..."
alembic upgrade head

echo "Starting uvicorn on port ${PORT:-8000}..."
exec uvicorn app.main:app --host 0.0.0.0 --port "${PORT:-8000}"
