"""The worker: runs queued script generations and video renders, one at a time, until stopped.

    uv run python -m app.worker

Run as many as the machine has cores for rendering; they share the queue in Postgres (app/services/jobs.py).
Ctrl+C or SIGTERM lets the current job finish first."""

import logging
import signal
import time

from app.main import request_id  # also sets up logging and puts every model on the metadata
from app.db.session import SessionLocal
from app.models.script_job import ScriptJob
from app.models.video_job import VideoJob
from app.services import cache, jobs, script_jobs
from app.services import videos as video_service

logger = logging.getLogger("app.worker")
POLL_SECONDS = 1.0
_stopping = False


def run_once() -> bool:
    """Runs one job if there is one. Scripts first: a person is waiting on the screen for those."""
    for model, running, run in ((ScriptJob, "running", script_jobs.run),
                                (VideoJob, "rendering", video_service.run_video_job)):
        with SessionLocal() as db:
            job = jobs.claim(db, model, running)
        if job:
            token = request_id.set(f"job-{str(job.id)[:8]}")  # every log line of this job carries its id
            try:
                run(job.id)
            finally:
                request_id.reset(token)
            return True
    return False


def _stop(*_):
    global _stopping
    _stopping = True
    logger.info("Worker stopping after the current job")


def main() -> None:
    signal.signal(signal.SIGINT, _stop)
    signal.signal(signal.SIGTERM, _stop)
    logger.info("Worker started")
    next_purge = 0.0
    while not _stopping:
        try:
            if time.monotonic() > next_purge:  # housekeeping, hourly
                logger.info("Purged %s expired cache entries", cache.purge())
                next_purge = time.monotonic() + 3600
            if not run_once():
                time.sleep(POLL_SECONDS)
        except Exception:  # the database went away: wait and carry on
            logger.exception("Worker loop error")
            time.sleep(5)


if __name__ == "__main__":
    main()
