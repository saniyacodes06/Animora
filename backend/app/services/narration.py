"""Narration: Google Cloud Text-to-Speech (Chirp 3 HD), one clip per scene.

Clips are cached by voice and text, so re-rendering a video does not use the free quota again.
"""

import hashlib
import json
import logging
import re
import subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from app.core.config import get_settings

# Voices checked against the GCP voice list. Chirp 3 HD is on the free tier.
VOICES = {
    "en": "en-IN-Chirp3-HD-Charon",
    "hi": "hi-IN-Chirp3-HD-Achernar",
    "mr": "mr-IN-Chirp3-HD-Schedar",
}
LANGUAGE_CODES = {"en": "en-IN", "hi": "hi-IN", "mr": "mr-IN"}
TTS_WORKERS = 8
PAD_SECONDS = 0.5  # silence after each clip, so scenes don't end mid-word


def _cache_dir() -> Path:
    path = Path(get_settings().media_dir) / "tts-cache"
    path.mkdir(parents=True, exist_ok=True)
    return path


# The renderer's cut (renderer/src/TemplateVideo.tsx TRANSITION_FRAMES = 10 at 30 fps). Scenes overlap
# by this much, and it must fit inside the silence after each clip or two voices overlap.
TRANSITION_SECONDS = 10 / 30
assert TRANSITION_SECONDS < PAD_SECONDS
LENGTH_TOLERANCE = 0.10  # the finished video must be within 10% of the requested length
MIN_RATE, MAX_RATE = 0.9, 1.2  # speaking rates that still sound natural
MAX_EXTRA_HOLD = 1.5  # seconds a short video may hold each scene after its line


def cuts(content: dict) -> int:
    """Transitions in the video: one per scene change, except inside a run of flow scenes, which the
    renderer plays as one clip (renderer/src/TemplateVideo.tsx, groups())."""
    from app.video_templates import registry

    try:
        template = registry.get(content.get("templateId", ""))
        flow = {t for t, sc in template.scenes.items() if any(layer.kind == "flow" for layer in sc.layers)}
    except Exception:  # unknown template (tests): every scene change is a cut
        flow = set()
    types = [s.get("type") for s in content["scenes"]]
    return sum(1 for a, b in zip(types, types[1:]) if not (a == b and a in flow))


def video_seconds(content: dict) -> float:
    """Length of the rendered file: the scenes overlap by one transition at each cut."""
    return sum(float(s["duration"]) for s in content["scenes"]) - TRANSITION_SECONDS * cuts(content)


def _synthesize_remote(text: str, language: str, rate: float = 1.0) -> bytes:
    from google.cloud import texttospeech as tts

    client = tts.TextToSpeechClient()
    response = client.synthesize_speech(
        input=tts.SynthesisInput(text=text),
        voice=tts.VoiceSelectionParams(language_code=LANGUAGE_CODES[language], name=VOICES[language]),
        audio_config=tts.AudioConfig(audio_encoding=tts.AudioEncoding.MP3, speaking_rate=rate),
    )
    return response.audio_content


def synthesize(text: str, language: str, rate: float = 1.0) -> bytes:
    voice = VOICES[language] if rate == 1.0 else f"{VOICES[language]}@{rate:.3f}"
    key = hashlib.sha256(f"{voice}\n{text}".encode("utf-8")).hexdigest()
    cached = _cache_dir() / f"{key}.mp3"
    if cached.exists():
        return cached.read_bytes()
    audio = _synthesize_remote(text, language, rate)
    cached.write_bytes(audio)
    return audio


def audio_seconds(path: Path) -> float:
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "json", str(path)],
        capture_output=True, text=True, check=True,
    )
    return float(json.loads(out.stdout)["format"]["duration"])


def word_starts(text: str, seconds: float) -> list[float]:
    """Start time of each word, spread over the clip by word length.

    shortcut: Chirp 3 HD returns no word timepoints (tested), so timing is estimated from word
    length; upgrade if a voice with timepoints is adopted.
    """
    words = text.split()
    weights = [len(w) + 1 for w in words]  # +1 for the gap after each word
    total = sum(weights) or 1
    starts, t = [], 0.0
    for w in weights:
        starts.append(round(t, 3))
        t += seconds * w / total
    return starts


LEXICON_DIR = Path(__file__).resolve().parents[1] / "pipeline" / "lexicon"


def lexicon(language: str) -> dict[str, str]:
    path = LEXICON_DIR / f"{language}.json"
    return json.loads(path.read_text(encoding="utf-8")) if path.is_file() else {}


def pronunciations(language: str, from_script: list[dict] | None = None, from_user: list[dict] | None = None) -> dict[str, str]:
    """Term -> spoken form. Priority: the project's own entries > the language lexicon > the AI's
    suggestions, so a fix made once in lexicon/{language}.json beats the AI, and the user beats both."""
    def table_of(entries):
        return {p["term"]: p["spoken"] for p in entries or [] if p.get("term") and p.get("spoken")}

    return {**table_of(from_script), **lexicon(language), **table_of(from_user)}


def spoken_text(text: str, table: dict[str, str]) -> str:
    """The TTS input: whole-word, case-sensitive replacements ("RAG" -> "rag"). Captions keep the
    written text, and word timings are computed from the written words."""
    if not table:
        return text
    pattern = re.compile(r"(?<![\w-])(" + "|".join(re.escape(t) for t in sorted(table, key=len, reverse=True)) + r")(?![\w-])")
    return pattern.sub(lambda m: table[m.group(1)], text)


def _voice_scenes(content: dict, planned: list[float], texts: list[str], spoken: list[str], language: str,
                  audio_dir: Path, rate: float) -> list[float]:
    """Synthesizes every scene at one speaking rate; returns each clip's seconds (0 for silent scenes)."""
    # All scenes at once: one Text-to-Speech call takes a few seconds, so doing them in turn adds up.
    with ThreadPoolExecutor(max_workers=TTS_WORKERS) as pool:
        clips = list(pool.map(lambda t: synthesize(t, language, rate) if t else None, spoken))
    lengths = []
    for i, (scene, text, audio) in enumerate(zip(content["scenes"], texts, clips)):
        scene["duration"] = planned[i]
        if not text:
            lengths.append(0.0)
            continue
        path = audio_dir / f"scene-{i}.mp3"
        path.write_bytes(audio)
        seconds = audio_seconds(path)
        lengths.append(seconds)
        scene["audio"] = f"audio/{path.name}"
        scene["wordStarts"] = word_starts(text, seconds)
        scene["duration"] = max(planned[i], seconds + PAD_SECONDS)
    return lengths


def narrate_template_script(content: dict, language: str, audio_dir: Path, target_seconds: float | None = None) -> dict:
    """Adds an audio clip to each scene and stretches the scene to fit it.

    With target_seconds, the length gate: a video more than 10% off target is voiced again at a
    speaking rate that brings it back (0.9 to 1.2), and a video still short holds each scene a little
    longer after its line. content["lengthCheck"] records the result.
    """
    audio_dir.mkdir(parents=True, exist_ok=True)
    content["language"] = language  # the renderer picks the template's fixed strings by it
    texts = [scene.get("narration", "").strip() for scene in content["scenes"]]
    table = pronunciations(language, content.get("pronunciations"), content.get("userPronunciations"))
    spoken = [spoken_text(t, table) for t in texts]
    planned = [float(scene["duration"]) for scene in content["scenes"]]
    # A script voiced before keeps its rate, so an edit re-voices only the changed scene (the rest are cached).
    rate = float(content.get("voiceRate") or 1.0)
    lengths = _voice_scenes(content, planned, texts, spoken, language, audio_dir, rate)
    if not target_seconds or content.get("voiceRate"):
        content["voiceRate"] = rate
        return content

    total = video_seconds(content)
    if abs(total - target_seconds) > LENGTH_TOLERANCE * target_seconds and sum(lengths):
        # Speech time must change by (total - target); aim at the target itself, not the edge of the band.
        speech = sum(lengths)
        rate = min(MAX_RATE, max(MIN_RATE, speech / max(1.0, speech - (total - target_seconds))))
        rate = round(rate, 3)
        if rate != 1.0:
            lengths = _voice_scenes(content, planned, texts, spoken, language, audio_dir, rate)
            total = video_seconds(content)
    short = target_seconds * (1 - LENGTH_TOLERANCE / 2) - total
    if short > 0:
        extra = min(MAX_EXTRA_HOLD, short / len(content["scenes"]))
        for scene in content["scenes"]:
            scene["duration"] = float(scene["duration"]) + extra
        total = video_seconds(content)
    content["voiceRate"] = rate
    content["lengthCheck"] = {
        "target": target_seconds, "seconds": round(total, 2), "rate": rate,
        "ok": abs(total - target_seconds) <= LENGTH_TOLERANCE * target_seconds,
    }
    log = logging.getLogger(__name__)
    (log.info if content["lengthCheck"]["ok"] else log.warning)("Length gate: %s", content["lengthCheck"])
    return content
