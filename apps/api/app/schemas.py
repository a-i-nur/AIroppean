from __future__ import annotations

from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class HealthResponse(BaseModel):
    status: str
    database: str


class ExampleVersionSummary(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    version: str
    sha256: str
    is_current: bool = Field(alias="isCurrent")
    created_at: datetime = Field(alias="createdAt")


class ExampleSummary(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    slug: str
    name: str
    summary: str
    category: str
    version: str
    icon: str | None = None
    data_schema: str | None = Field(default=None, alias="dataSchema")
    sha256: str
    url: str
    updated_at: datetime = Field(alias="updatedAt")


class ExampleListResponse(BaseModel):
    examples: list[ExampleSummary]


class ExampleDetailResponse(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    slug: str
    name: str
    summary: str
    category: str
    version: str
    icon: str | None = None
    data_schema: str | None = Field(default=None, alias="dataSchema")
    sha256: str
    url: str
    manifest: dict[str, Any]
    html: str
    sample_data: Any | None = Field(default=None, alias="sampleData")
    versions: list[ExampleVersionSummary]
    updated_at: datetime = Field(alias="updatedAt")


class ValidationIssue(BaseModel):
    code: str
    field: str
    message: str


class ValidationSummary(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    app_id: str | None = Field(default=None, alias="appId")
    data_schema: str | None = Field(default=None, alias="dataSchema")
    manifest_bytes: int = Field(alias="manifestBytes")
    html_bytes: int = Field(alias="htmlBytes")
    data_bytes: int | None = Field(default=None, alias="dataBytes")


class ValidationResult(BaseModel):
    valid: bool
    errors: list[ValidationIssue]
    warnings: list[ValidationIssue]
    summary: ValidationSummary
