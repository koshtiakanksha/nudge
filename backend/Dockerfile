FROM python:3.12-slim AS base

# System deps: psycopg2/cryptography build deps, plus minimal libs Prophet's
# cmdstan needs if you choose to compile it at build time (see note below).
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    libpq-dev \
    curl \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Optionally pre-install Prophet's cmdstan backend at build time so real
# Prophet forecasting runs instead of falling back to the moving-average
# projection. This adds several minutes to the build, so it's off by
# default: launch ships the moving-average baseline (see plan Phase 5),
# and forecasting falls back gracefully when cmdstan is absent. Enable
# with --build-arg INSTALL_CMDSTAN=1.
ARG INSTALL_CMDSTAN=0
RUN if [ "$INSTALL_CMDSTAN" = "1" ]; then \
        python -c "import cmdstanpy; cmdstanpy.install_cmdstan()"; \
    fi

COPY . .

EXPOSE 8000

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
