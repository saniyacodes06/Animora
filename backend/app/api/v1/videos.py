import uuid

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status
from fastapi import Response
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.session import get_db
from app.models.user import User
from app.schemas.video import VideoJobRead
from app.services import projects as project_service
from app.services import scripts as script_service
from app.services import storage
from app.services import videos as video_service

router = APIRouter(prefix="/projects/{project_id}/videos", tags=["videos"])


def _owned_project(db: Session, user: User, project_id: uuid.UUID):
    project = project_service.get_project(db, user.id, project_id)
    if project is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")
    return project


def _owned_job(db: Session, user: User, project_id: uuid.UUID, job_id: uuid.UUID):
    _owned_project(db, user, project_id)
    job = video_service.get_video_job(db, project_id, job_id)
    if job is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Video not found")
    return job


@router.get("", response_model=list[VideoJobRead])
def list_videos(
    project_id: uuid.UUID,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _owned_project(db, user, project_id)
    return video_service.list_video_jobs(db, project_id)


@router.post("", response_model=VideoJobRead, status_code=status.HTTP_202_ACCEPTED)
def create_video(
    project_id: uuid.UUID,
    background_tasks: BackgroundTasks,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    project = _owned_project(db, user, project_id)
    script = script_service.latest_script(db, project_id)
    if script is None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Generate a script first")
    job = video_service.create_video_job(db, project, script)
    background_tasks.add_task(video_service.run_video_job, job.id)
    return job


@router.get("/{job_id}", response_model=VideoJobRead)
def get_video(
    project_id: uuid.UUID,
    job_id: uuid.UUID,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return _owned_job(db, user, project_id, job_id)


@router.get("/{job_id}/file")
def download_video(
    project_id: uuid.UUID,
    job_id: uuid.UUID,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    job = _owned_job(db, user, project_id, job_id)
    if job.status != "done" or not job.output_path:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Video is not ready")
    # shortcut: the whole MP4 is read into memory; stream it or use signed URLs once videos get long.
    return Response(
        content=storage.read_video(job.output_path),
        media_type="video/mp4",
        headers={"Content-Disposition": f'attachment; filename="{job.id}.mp4"'},
    )
