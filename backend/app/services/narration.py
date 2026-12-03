"""Narration: Google Cloud Text-to-Speech (Chirp 3 HD), one clip per scene.

Clips are cached by voice and text, so re-rendering a video does not use the free quota again.
"""

import hashlib
import json
import subprocess
from pathlib import Path

from app.core.config import get_settings

# Voices checked against the GCP voice list. Chirp 3 HD is on the free tier.
VOICES = {
    "en": "en-IN-Chirp3-HD-Charon",
    "hi": "hi-IN-Chirp3-HD-Achernar",
    "mr": "mr-IN-Chirp3-HD-Schedar",
}
LANGUAGE_CODES = {"en": "en-IN", "hi": "hi-IN", "mr": "mr-IN"}
PAD_SECONDS = 0.5  # silence after each clip, so scenes don't end mid-word


def _cache_dir() -> Path:
    path = Path(get_settings().media_dir) / "tts-cache"
    path.mkdir(parents=True, exist_ok=True)
    return path


def _synthesize_remote(text: str, language: str) -> bytes:
    from google.cloud import texttospeech as tts

    client = tts.TextToSpeechClient()
    response = client.synthesize_speech(
        input=tts.SynthesisInput(text=text),
        voice=tts.VoiceSelectionParams(language_code=LANGUAGE_CODES[language], name=VOICES[language]),
        audio_config=tts.AudioConfig(audio_encoding=tts.AudioEncoding.MP3),
    )
    return response.audio_content


def synthesize(text: str, language: str) -> bytes:
    key = hashlib.sha256(f"{VOICES[language]}\n{text}".encode("utf-8")).hexdigest()
    cached = _cache_dir() / f"{key}.mp3"
    if cached.exists():
        return cached.read_bytes()
    audio = _synthesize_remote(text, language)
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


def narrate_template_script(content: dict, language: str, audio_dir: Path) -> dict:
    """Adds an audio clip to each scene and stretches the scene to fit it.

    shortcut: scene length follows the voice, so the video can run longer than the template's
    duration range; upgrade to speeding up speech or re-asking the AI for shorter text.
    """
    audio_dir.mkdir(parents=True, exist_ok=True)
    for i, scene in enumerate(content["scenes"]):
        text = scene.get("narration", "").strip()
        if not text:
            continue
        path = audio_dir / f"scene-{i}.mp3"
        path.write_bytes(synthesize(text, language))
        seconds = audio_seconds(path)
        scene["audio"] = f"audio/{path.name}"
        scene["wordStarts"] = word_starts(text, seconds)
        scene["duration"] = max(float(scene["duration"]), seconds + PAD_SECONDS)
    return content
