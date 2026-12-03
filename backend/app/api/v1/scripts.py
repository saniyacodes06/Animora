import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.session import get_db
from app.models.user import User
from app.providers.llm.base import LLMError, LLMProvider
from app.providers.llm.factory import get_llm_provider
from app.schemas.script import ScriptVersionRead
from app.services import projects as project_service
from app.services import scripts as script_service
from app.services import template_scripts
from app.video_templates import ScriptValidationError

router = APIRouter(prefix="/projects/{project_id}/script", tags=["scripts"])


def _owned_project(db: Session, user: User, project_id: uuid.UUID):
    project = project_service.get_project(db, user.id, project_id)
    if project is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")
    return project


@router.post("/generate", response_model=ScriptVersionRead, status_code=status.HTTP_201_CREATED)
def generate(
    project_id: uuid.UUID,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    provider: LLMProvider = Depends(get_llm_provider),
):
    project = _owned_project(db, user, project_id)
    try:
        if project.template_id:
            return template_scripts.generate_template_script(db, provider, project)
        return script_service.generate_script(db, provider, project)
    except script_service.MissingTopicError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except template_scripts.UnknownTemplateError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except ScriptValidationError as exc:
        raise HTTPException(status_code=502, detail="The AI script did not fit the template. Please try again.") from exc
    except LLMError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.get("", response_model=ScriptVersionRead)
def get_latest(
    project_id: uuid.UUID,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _owned_project(db, user, project_id)
    script = script_service.latest_script(db, project_id)
    if script is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No script yet")
    return script


@router.get("/versions", response_model=list[ScriptVersionRead])
def list_versions(
    project_id: uuid.UUID,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _owned_project(db, user, project_id)
    return script_service.list_scripts(db, project_id)
