import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

# Allowed values. Kept in one place so the API, validation and frontend options match.
Audience = Literal["general", "students", "professionals"]
ExplanationLevel = Literal["beginner", "intermediate", "advanced"]
Language = Literal["en", "hi", "mr"]  # English, Hindi, Marathi
AspectRatio = Literal["16:9"]
VisualStyle = Literal["clean"]
ProjectStatus = Literal["draft", "archived"]
SourceMode = Literal["topic", "script", "spec"]

MIN_DURATION_SECONDS = 30
MAX_DURATION_SECONDS = 180  # 3 minutes


class ProjectSettings(BaseModel):
    template_id: str = Field(default="template1", max_length=64)  # "" = generic script
    audience: Audience = "general"
    explanation_level: ExplanationLevel = "beginner"
    duration_seconds: int = Field(default=90, ge=MIN_DURATION_SECONDS, le=MAX_DURATION_SECONDS)
    language: Language = "en"
    aspect_ratio: AspectRatio = "16:9"
    visual_style: VisualStyle = "clean"


class ProjectCreate(ProjectSettings):
    model_config = ConfigDict(extra="forbid")

    title: str = Field(min_length=1, max_length=120)
    topic: str = Field(default="", max_length=2000)
    source_mode: SourceMode = "topic"


class ProjectUpdate(BaseModel):
    """Partial update. Only the fields you send are changed."""

    model_config = ConfigDict(extra="forbid")

    title: str | None = Field(default=None, min_length=1, max_length=120)
    topic: str | None = Field(default=None, max_length=2000)
    audience: Audience | None = None
    explanation_level: ExplanationLevel | None = None
    duration_seconds: int | None = Field(
        default=None, ge=MIN_DURATION_SECONDS, le=MAX_DURATION_SECONDS
    )
    language: Language | None = None
    aspect_ratio: AspectRatio | None = None
    visual_style: VisualStyle | None = None
    template_id: str | None = Field(default=None, max_length=64)
    status: ProjectStatus | None = None
    source_mode: SourceMode | None = None


class ProjectRead(ProjectSettings):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    title: str
    topic: str
    source_mode: SourceMode
    source_text: str
    status: ProjectStatus
    created_at: datetime
    updated_at: datetime
