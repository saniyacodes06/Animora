"""Saves everything a generation produces under media/generations/<project_id>/, for debugging and prompt tuning.

ponytail: plain files on local disk, no cleanup; move to a DB table or bucket if this needs to survive deploys.
"""

import json
import logging
from datetime import datetime
from pathlib import Path

from app.core.config import get_settings

logger = logging.getLogger(__name__)


def new_run_dir(project_id, kind: str) -> Path:
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S-%f")
    path = Path(get_settings().media_dir) / "generations" / str(project_id) / f"{stamp}-{kind}"
    path.mkdir(parents=True, exist_ok=True)
    return path


def save(run_dir: Path, name: str, data) -> None:
    """Write text as-is, anything else as pretty JSON. Never raises: saving must not break generation."""
    try:
        path = run_dir / name
        if isinstance(data, str):
            path.write_text(data, encoding="utf-8")
        else:
            path.write_text(json.dumps(data, ensure_ascii=False, indent=2, default=str), encoding="utf-8")
    except Exception:
        logger.exception("Could not save %s in %s", name, run_dir)
