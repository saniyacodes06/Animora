"""OpenRouter adapter (OpenAI-compatible chat completions), for model ids with a vendor prefix such as
"openai/gpt-6-luna". Only generate_json: the chain stages that STAGE_MODELS sends here use JSON schemas."""

from __future__ import annotations

import json
import logging
import urllib.error
import urllib.request

from app.providers.llm.base import LLMInvalidOutputError, LLMRateLimitedError, LLMUnavailableError
from app.providers.llm.gemini import _parse_json

logger = logging.getLogger(__name__)

URL = "https://openrouter.ai/api/v1/chat/completions"
EFFORT = {"minimal": "minimal", "low": "low", "medium": "medium", "high": "high"}


def is_openrouter_model(model: str) -> bool:
    return "/" in model


class OpenRouterProvider:
    name = "openrouter"

    def __init__(self, api_key: str, timeout_seconds: int):
        self._key = api_key
        self._timeout = timeout_seconds
        self.model = ""
        self.last_model_used = ""
        self.last_usage: dict[str, int] = {}

    def generate_json(self, prompt: str, json_schema: dict, thinking: str | None = None, model: str = "") -> dict:
        body = {
            "model": model,
            "messages": [{"role": "user", "content": prompt}],
            "response_format": {"type": "json_schema", "json_schema": {"name": "reply", "strict": False, "schema": json_schema}},
            "reasoning": {"effort": EFFORT.get(thinking or "low", "low")},
        }
        request = urllib.request.Request(URL, data=json.dumps(body).encode(), method="POST", headers={
            "Authorization": f"Bearer {self._key}", "Content-Type": "application/json", "X-Title": "Animora"})
        try:
            with urllib.request.urlopen(request, timeout=self._timeout) as response:
                data = json.loads(response.read())
        except urllib.error.HTTPError as exc:
            if exc.code == 429:
                raise LLMRateLimitedError("The AI service is busy right now. Please wait a minute and try again.") from exc
            logger.warning("OpenRouter %s answered HTTP %s", model, exc.code)
            raise LLMUnavailableError("The AI service is busy right now. Please wait a minute and try again.") from exc
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
            logger.warning("OpenRouter %s failed: %s", model, type(exc).__name__)
            raise LLMUnavailableError("The AI service is busy right now. Please wait a minute and try again.") from exc
        try:
            text = data["choices"][0]["message"]["content"]
        except (KeyError, IndexError, TypeError) as exc:
            raise LLMInvalidOutputError("The AI service returned an empty reply.") from exc
        result = _parse_json(text)
        usage = data.get("usage") or {}
        thinking_tokens = (usage.get("completion_tokens_details") or {}).get("reasoning_tokens") or 0
        self.last_model_used = model  # the id we asked for, so MODEL_PRICES and logs match the config
        self.last_usage = {"input": usage.get("prompt_tokens") or 0,
                           "output": (usage.get("completion_tokens") or 0) - thinking_tokens, "thinking": thinking_tokens}
        return result


class RoutedProvider:
    """Gemini by default; a per-call model list (STAGE_MODELS) may mix OpenRouter ids ("openai/...") and
    Gemini names, tried in order, so a stage can fall back from one service to the other."""

    name = "routed"

    def __init__(self, gemini, openrouter: OpenRouterProvider | None, default_models: list[str] | None = None):
        self.gemini = gemini
        self.openrouter = openrouter
        self.default_models = default_models or []  # STAGE_MODELS["default"]: calls that name no models
        self.model = gemini.model
        self._last = gemini

    @property
    def last_model_used(self) -> str:
        return self._last.last_model_used

    @property
    def last_usage(self) -> dict:
        return getattr(self._last, "last_usage", {})

    def stream_text(self, prompt: str, thinking: str | None = "low"):
        self._last = self.gemini
        return self.gemini.stream_text(prompt, thinking)

    def generate_structured(self, prompt, response_model):
        self._last = self.gemini
        return self.gemini.generate_structured(prompt, response_model)

    def generate_json(self, prompt: str, json_schema: dict, thinking: str | None = None,
                      models: list[str] | None = None) -> dict:
        models = models or self.default_models
        if not models or not any(is_openrouter_model(m) for m in models):
            self._last = self.gemini
            return self.gemini.generate_json(prompt, json_schema, thinking=thinking, **({"models": models} if models else {}))
        error = None
        for model in models:
            if is_openrouter_model(model) and self.openrouter is None:
                continue
            target = self.openrouter if is_openrouter_model(model) else self.gemini
            try:
                if target is self.openrouter:
                    result = self.openrouter.generate_json(prompt, json_schema, thinking, model=model)
                else:
                    result = self.gemini.generate_json(prompt, json_schema, thinking=thinking, models=[model])
                self._last = target
                return result
            except (LLMUnavailableError, LLMRateLimitedError, LLMInvalidOutputError) as exc:
                logger.warning("Model %s failed (%s), trying the next one", model, type(exc).__name__)
                error = exc
        raise error or LLMUnavailableError("No AI model is configured for this step.")
