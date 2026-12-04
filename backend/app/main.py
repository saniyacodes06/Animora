import logging
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1.chat import router as chat_router
from app.api.v1.health import router as health_router
from app.api.v1.me import router as me_router
from app.api.v1.projects import router as projects_router
from app.api.v1.scripts import router as scripts_router
from app.api.v1.videos import router as videos_router
from app.video_templates.router import router as templates_router
from app.core.config import get_settings
from app.db.session import SessionLocal
from app.services import videos as video_service

settings = get_settings()

# App logs go to the console and to media/logs/animora.log. Uvicorn keeps its own access logs.
_log_dir = Path(settings.media_dir) / "logs"
_log_dir.mkdir(parents=True, exist_ok=True)
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(name)s: %(message)s",
    handlers=[logging.StreamHandler(), logging.FileHandler(_log_dir / "animora.log", encoding="utf-8")],
    force=True,  # an imported library (Manim) installs its own root handler first; ours must win
)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    with SessionLocal() as db:
        video_service.fail_interrupted_jobs(db)
    yield


app = FastAPI(title="Animora API", version=settings.app_version, lifespan=lifespan)

# Narrow CORS: only the configured frontend origin(s) may call the API from a browser.
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_methods=["GET", "POST", "PATCH", "DELETE"],
    allow_headers=["*"],
)

app.include_router(health_router, prefix="/api/v1")
app.include_router(me_router, prefix="/api/v1")
app.include_router(projects_router, prefix="/api/v1")
app.include_router(scripts_router, prefix="/api/v1")
app.include_router(chat_router, prefix="/api/v1")
app.include_router(videos_router, prefix="/api/v1")
app.include_router(templates_router, prefix="/api/v1")
