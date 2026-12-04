import uuid
from datetime import datetime

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class ScriptSection(BaseModel):
    """One part of the explainer. Narration is spoken; on-screen points appear as text.

    No extra="forbid" here: Gemini's response schema rejects additionalProperties.
    Length limits below are still enforced when the reply is parsed.
    """

    title: str = Field(min_length=1, max_length=120)
    narration: str = Field(min_length=1, max_length=1500)
    on_screen_points: list[str] = Field(default_factory=list, max_length=5)


class GeneratedScript(BaseModel):
    """The structure the AI must return. Anything else is rejected before saving."""

    title: str = Field(min_length=1, max_length=120)
    sections: list[ScriptSection] = Field(min_length=1, max_length=12)


class ScriptVersionRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    version: int
    model: str
    origin: str
    content: GeneratedScript | dict  # dict = a template script (see video_templates.validate_script)
    created_at: datetime


UserMode = Literal["script", "spec"]


class UserText(BaseModel):
    """A pasted script (plain text) or scene spec (JSON). Limits are checked again after HTML is stripped."""

    model_config = ConfigDict(extra="forbid")

    text: str = Field(min_length=1, max_length=60_000)
    mode: UserMode = "script"
    keep_language: bool = False  # the user confirmed: make it in the project's language anyway


class UserTextCheck(BaseModel):
    errors: list[str]
    title: str
    scenes: list[dict]
    detected_language: str | None
    estimated_seconds: float | None
    numbers: list[str]


class PolishSuggestion(BaseModel):
    scene: int
    before: str
    after: str
    why: str


class SceneEdit(BaseModel):
    model_config = ConfigDict(extra="forbid")

    narration: str | None = Field(default=None, max_length=5000)
    slots: dict[str, str] | None = None
