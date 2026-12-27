FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    AIROPPEAN_DOCS_DIR=/app/docs

WORKDIR /app

COPY apps/api/pyproject.toml /app/pyproject.toml
COPY apps/api/app /app/app
COPY apps/api/alembic.ini /app/alembic.ini
COPY apps/api/alembic /app/alembic
COPY docs/workspace-agents.md /app/docs/workspace-agents.md
COPY docs/workspace-format.md /app/docs/workspace-format.md

RUN pip install --no-cache-dir . \
    && chmod +x /app/app/entrypoint.sh \
    && useradd --create-home --uid 10001 appuser \
    && chown -R appuser:appuser /app

USER appuser

EXPOSE 8000

ENTRYPOINT ["/app/app/entrypoint.sh"]
