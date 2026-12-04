import threading
import json
import subprocess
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


# Repo root is four levels up from this file: backend/app/services/render.py
RENDERER_DIR = Path(__file__).resolve().parents[3] / "renderer"
REMOTION_TIMEOUT_SECONDS = 900


def render_template_script(content: dict, output_dir: Path, name: str, audio_dir: Path | None = None) -> Path:
    """Render a template script (templateId + scenes) to MP4 with the Remotion renderer."""
    output_dir.mkdir(parents=True, exist_ok=True)
    script_path = output_dir / f"{name}-script.json"
    script_path.write_text(json.dumps(content), encoding="utf-8")
    out = output_dir / f"{name}.mp4"
    args = ["node", "render.mjs", str(script_path), str(out)]
    if audio_dir is not None:
        args.append(str(audio_dir))
    result = subprocess.run(
        args,
        cwd=RENDERER_DIR,
        capture_output=True,
        text=True,
        timeout=REMOTION_TIMEOUT_SECONDS,
    )
    script_path.unlink(missing_ok=True)
    if result.returncode != 0 or not out.exists():
        raise RuntimeError(f"Remotion render failed: {(result.stderr or result.stdout).strip()[-400:]}")
    normalize_loudness(out)
    return out


# Shorts and Reels play at about -14 LUFS; quieter videos sound weak next to others in the feed.
TARGET_LUFS = -14
TRUE_PEAK = -1.5  # aims under the -1 dBTP limit: AAC encoding overshoots by a few tenths


def normalize_loudness(path: Path) -> None:
    """Two-pass ffmpeg loudnorm to TARGET_LUFS: measure, then one linear gain change (no pumping).
    The video stream is copied, not re-encoded."""
    target = f"I={TARGET_LUFS}:TP={TRUE_PEAK}:LRA=11"
    measure = subprocess.run(
        ["ffmpeg", "-hide_banner", "-i", str(path), "-af", f"loudnorm={target}:print_format=json", "-f", "null", "-"],
        capture_output=True, text=True, timeout=REMOTION_TIMEOUT_SECONDS,
    )
    m = json.loads(measure.stderr[measure.stderr.rindex("{"):measure.stderr.rindex("}") + 1])
    loud = path.with_suffix(".loud.mp4")
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-i", str(path), "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-ar", "48000",
         "-af", f"loudnorm={target}:measured_I={m['input_i']}:measured_TP={m['input_tp']}:measured_LRA={m['input_lra']}"
                f":measured_thresh={m['input_thresh']}:offset={m['target_offset']}:linear=true",
         str(loud)],
        check=True, timeout=REMOTION_TIMEOUT_SECONDS,
    )
    loud.replace(path)
