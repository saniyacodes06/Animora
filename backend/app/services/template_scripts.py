import uuid

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.project import Project
from app.models.script_version import ScriptVersion
from app.providers.llm.base import LLMProvider
from app.video_templates import ScriptValidationError, build_prompt, build_response_schema, registry, validate_script


class UnknownTemplateError(ValueError):
    pass


def generate_template_script(db: Session, provider: LLMProvider, project: Project) -> ScriptVersion:
    template = registry.get(project.template_id)
    if template is None:
        raise UnknownTemplateError(f"Template '{project.template_id}' does not exist.")

    prompt = build_prompt(template, project.topic.strip())
    schema = build_response_schema(template)
    errors: list[str] = []
    clean = None
    for _ in range(2):  # one retry, with the validator's complaints added to the prompt
        attempt_prompt = prompt if not errors else prompt + "\n\nFix these problems in your reply: " + "; ".join(errors)
        raw = provider.generate_json(attempt_prompt, schema)
        try:
            clean, _warnings = validate_script(template, raw)
            break
        except ScriptValidationError as exc:
            errors = exc.errors
    if clean is None:
        raise ScriptValidationError(errors)

    next_version = db.execute(
        select(func.coalesce(func.max(ScriptVersion.version), 0)).where(ScriptVersion.project_id == project.id)
    ).scalar_one() + 1
    version = ScriptVersion(
        project_id=project.id,
        version=next_version,
        content=clean,
        model=provider.last_model_used,
    )
    db.add(version)
    db.commit()
    db.refresh(version)
    return version
