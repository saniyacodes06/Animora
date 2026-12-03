import uuid
from datetime import datetime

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
    content: GeneratedScript | dict  # dict = a template script (see video_templates.validate_script)
    created_at: datetime
