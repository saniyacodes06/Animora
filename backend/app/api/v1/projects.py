import uuid

from typing import Annotated

from fastapi import APIRouter, Body, Depends, HTTPException, Response, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.session import get_db
from app.models.user import User
from app.schemas.project import MAX_PRONUNCIATIONS, Pronunciation, ProjectCreate, ProjectRead, ProjectUpdate
from app.services import narration, pronunciation_list
from app.services import projects as project_service
from app.services import scripts as script_service
from app.video_templates import registry
from app.services import videos as video_service

router = APIRouter(prefix="/projects", tags=["projects"])


def _get_owned_project(db: Session, user: User, project_id: uuid.UUID):
    project = project_service.get_project(db, user.id, project_id)
    if project is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")
    return project


@router.post("", response_model=ProjectRead, status_code=status.HTTP_201_CREATED)
def create_project(
    data: ProjectCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _check_template(data.template_id)
    return project_service.create_project(db, user.id, data)


def _check_template(template_id: str) -> None:
    if template_id and registry.get(template_id) is None:
        raise HTTPException(status_code=422, detail=f"Template '{template_id}' does not exist.")


@router.get("", response_model=list[ProjectRead])
def list_projects(
    include_archived: bool = False,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return project_service.list_projects(db, user.id, include_archived=include_archived)


@router.get("/{project_id}", response_model=ProjectRead)
def get_project(
    project_id: uuid.UUID,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return _get_owned_project(db, user, project_id)


@router.patch("/{project_id}", response_model=ProjectRead)
def update_project(
    project_id: uuid.UUID,
    data: ProjectUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    project = _get_owned_project(db, user, project_id)
    return project_service.update_project(db, project, data)


@router.delete("/{project_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_project(
    project_id: uuid.UUID,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    project = _get_owned_project(db, user, project_id)
    video_service.remove_project_media(db, project.id)
    project_service.delete_project(db, project)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


class DetectRequest(BaseModel):
    text: str | None = Field(default=None, max_length=60_000)  # none: the latest script's narration


class PreviewRequest(BaseModel):
    spoken: str = Field(min_length=1, max_length=80)


@router.post("/{project_id}/pronunciations/detect")
def detect_pronunciations(
    project_id: uuid.UUID,
    data: DetectRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[dict]:
    """Terms to check, each with the spoken form the voice will use and its source (you, lexicon, ai, spelled)."""
    project = _get_owned_project(db, user, project_id)
    script = script_service.latest_script(db, project_id)
    content = script.content if script else {}
    text = data.text if data.text is not None else " ".join(s.get("narration", "") for s in content.get("scenes") or [])
    return pronunciation_list.detect(text, project.language, content.get("pronunciations"), project.pronunciations)


@router.put("/{project_id}/pronunciations", response_model=list[Pronunciation])
def save_pronunciations(
    project_id: uuid.UUID,
    entries: Annotated[list[Pronunciation], Body(max_length=MAX_PRONUNCIATIONS)],
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Replaces the project's list. Used by the next voiceover; captions keep the written terms."""
    project = _get_owned_project(db, user, project_id)
    try:
        project.pronunciations = pronunciation_list.clean_entries([e.model_dump() for e in entries])
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    db.commit()
    return project.pronunciations


@router.post("/{project_id}/pronunciations/preview")
def preview_pronunciation(
    project_id: uuid.UUID,
    data: PreviewRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    """The voice saying one spoken form (cached, like every clip)."""
    project = _get_owned_project(db, user, project_id)
    spoken = pronunciation_list.TAG.sub("", data.spoken).strip()
    if not spoken:
        raise HTTPException(status_code=422, detail="Nothing to say.")
    return Response(content=narration.synthesize(spoken, project.language), media_type="audio/mpeg")
