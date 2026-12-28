from __future__ import annotations

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

from fastapi import Depends, FastAPI, HTTPException, Path, Query
from fastapi.responses import JSONResponse
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session
from starlette.types import Receive, Scope, Send

from app.catalog import (
    check_database_health,
    get_published_example,
    list_published_examples,
)
from app.db import get_db
from app.mcp_server import create_mcp_server
from app.schemas import ExampleDetailResponse, ExampleListResponse, HealthResponse


class _ExactPathMCPMiddleware:
    """Routes exact /mcp (and /mcp/) to the mounted Streamable HTTP ASGI app without 307 redirects."""

    def __init__(self, app: Any, mcp_app: Any, path: str = "/mcp") -> None:
        self.app = app
        self.mcp_app = mcp_app
        self.path = path.rstrip("/")

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http" and scope["path"] in {self.path, self.path + "/"}:
            forwarded = dict(scope)
            forwarded["path"] = "/"
            forwarded["raw_path"] = b"/"
            await self.mcp_app(forwarded, receive, send)
            return
        await self.app(scope, receive, send)


def create_app() -> FastAPI:
    mcp_server = create_mcp_server()
    mcp_asgi_app = mcp_server.streamable_http_app()

    @asynccontextmanager
    async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
        async with mcp_server.session_manager.run():
            yield

    app = FastAPI(
        title="airoppean API",
        version="0.1.0",
        docs_url="/api/docs",
        openapi_url="/api/openapi.json",
        lifespan=lifespan,
    )

    @app.get("/api/health", response_model=HealthResponse)
    def health(db: Session = Depends(get_db)) -> HealthResponse | JSONResponse:
        try:
            check_database_health(db)
        except SQLAlchemyError:
            return JSONResponse(
                status_code=503,
                content={"status": "degraded", "database": "unavailable"},
            )
        return HealthResponse(status="ok", database="ok")

    @app.get("/api/examples", response_model=ExampleListResponse)
    def list_examples_endpoint(
        category: str | None = Query(default=None, pattern=r"^[a-z0-9-]+$", max_length=64),
        db: Session = Depends(get_db),
    ) -> ExampleListResponse:
        return ExampleListResponse(examples=list_published_examples(db, category=category))

    @app.get("/api/examples/{slug}", response_model=ExampleDetailResponse)
    def get_example_endpoint(
        slug: str = Path(pattern=r"^[a-z0-9-]+$", min_length=1, max_length=64),
        db: Session = Depends(get_db),
    ) -> ExampleDetailResponse:
        example = get_published_example(db, slug)
        if example is None:
            raise HTTPException(status_code=404, detail="Example not found")
        return example

    app.add_middleware(_ExactPathMCPMiddleware, mcp_app=mcp_asgi_app, path="/mcp")
    return app


app = create_app()
