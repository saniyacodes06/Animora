import threading
from pathlib import Path

from manim import config

from app.render.manim_scenes import PlanScene
from app.schemas.scene import ScenePlan


_render_lock = threading.Lock()  # Manim's config is global, so set it and render under one lock


def render_plan(plan: ScenePlan, output_dir: Path, name: str) -> Path:
    """Render a scene plan to an MP4 in output_dir and return the file path.

    shortcut: fixed 720p/30fps, one render at a time (global Manim config and lock);
    upgrade to a per-job config and a worker queue when load grows.
    """
    with _render_lock:
        config.pixel_width = 1280
        config.pixel_height = 720
        config.frame_rate = 30
        config.media_dir = str(output_dir / "media")
        config.output_file = name
        config.disable_caching = True
        scene = PlanScene(plan)
        scene.render()
        return Path(scene.renderer.file_writer.movie_file_path)
