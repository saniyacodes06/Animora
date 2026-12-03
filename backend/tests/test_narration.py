from app.services import narration
from tests.fake_tts import no_real_tts, silent_mp3  # noqa: F401


def _content(*narrations):
    return {
        "templateId": "template1",
        "scenes": [{"type": "point", "duration": 3, "narration": n, "slots": {}} for n in narrations],
    }


def test_each_scene_gets_audio_and_stretches_to_fit(monkeypatch, tmp_path, no_real_tts):
    monkeypatch.setenv("MEDIA_DIR", str(tmp_path))
    from app.core.config import get_settings
    get_settings.cache_clear()
    try:
        out = narration.narrate_template_script(_content("A long narration.", ""), "en", tmp_path / "audio")
    finally:
        get_settings.cache_clear()
    first, second = out["scenes"]
    assert first["audio"] == "audio/scene-0.mp3"
    assert (tmp_path / "audio" / "scene-0.mp3").exists()
    assert first["duration"] >= 1.5  # clip is 1.5 s; scene grows to fit
    assert "audio" not in second  # empty narration gets no clip
    assert no_real_tts == [("A long narration.", "en")]


def test_repeat_text_is_served_from_cache(monkeypatch, tmp_path, no_real_tts):
    monkeypatch.setenv("MEDIA_DIR", str(tmp_path))
    from app.core.config import get_settings
    get_settings.cache_clear()
    try:
        narration.narrate_template_script(_content("Same words."), "hi", tmp_path / "a")
        narration.narrate_template_script(_content("Same words."), "hi", tmp_path / "b")
    finally:
        get_settings.cache_clear()
    assert len(no_real_tts) == 1  # second call did not reach the TTS API
    assert (tmp_path / "b" / "scene-0.mp3").exists()


def test_each_language_uses_its_own_voice():
    assert narration.VOICES["mr"].startswith("mr-IN-Chirp3-HD-")
    assert narration.VOICES["hi"].startswith("hi-IN-Chirp3-HD-")
    assert narration.VOICES["en"].startswith("en-IN-Chirp3-HD-")


def test_word_starts_follow_word_length_and_stay_inside_the_clip():
    starts = narration.word_starts("a extraordinary day", 4.0)
    assert len(starts) == 3
    assert starts[0] == 0
    assert starts == sorted(starts)
    assert starts[-1] < 4.0
    # the long word takes more time than the short one before it
    assert starts[2] - starts[1] > starts[1] - starts[0]


def test_narrated_scene_carries_word_starts(monkeypatch, tmp_path, no_real_tts):
    monkeypatch.setenv("MEDIA_DIR", str(tmp_path))
    from app.core.config import get_settings
    get_settings.cache_clear()
    try:
        out = narration.narrate_template_script(_content("One two three."), "en", tmp_path / "audio")
    finally:
        get_settings.cache_clear()
    assert len(out["scenes"][0]["wordStarts"]) == 3
