import json
import logging
import time
from collections.abc import Callable, Sequence

from google import genai
from google.genai import errors as genai_errors
from google.genai import types
from pydantic import ValidationError

from app.providers.llm.base import (
    LLMInvalidOutputError,
    LLMRateLimitedError,
    LLMUnavailableError,
    T,
)

logger = logging.getLogger(__name__)

ATTEMPTS_PER_MODEL = 2  # first try plus one retry for overload or timeouts
TOTAL_BUDGET_SECONDS = 120  # hard cap so one click never waits for minutes
RETRY_WAIT_SECONDS = 2


def _parse_json(text: str | None) -> dict:
    if not text:
        raise LLMInvalidOutputError("The AI service returned an empty reply.")
    try:
        data = json.loads(text)
    except json.JSONDecodeError as exc:
        raise LLMInvalidOutputError("The AI service returned a reply in an unexpected format. Please try again.") from exc
    if not isinstance(data, dict):
        raise LLMInvalidOutputError("The AI service returned a reply in an unexpected format. Please try again.")
    return data


class GeminiProvider:
    """Gemini Developer API adapter. All Google SDK details stay in this file.

    Tries the main model first. If it is overloaded or unavailable, it tries the
    fallback models in order, within a total time budget.
    """

    name = "gemini"

    def __init__(
        self,
        api_key: str,
        models: Sequence[str],
        timeout_seconds: int,
        sleep: Callable[[float], None] = time.sleep,
        clock: Callable[[], float] = time.monotonic,
    ):
        if not models:
            raise ValueError("At least one Gemini model name is required")
        self._models = list(models)
        self.model = self._models[0]  # the model we prefer; fallbacks are used only if needed
        self.last_model_used = self.model  # set after each successful call
        self._client = genai.Client(
            api_key=api_key,
            # The SDK expects milliseconds.
            http_options=types.HttpOptions(timeout=timeout_seconds * 1000),
        )
        self._sleep = sleep
        self._clock = clock

    def generate_structured(self, prompt: str, response_model: type[T]) -> T:
        return self._call(prompt, response_model)

    def generate_json(self, prompt: str, json_schema: dict) -> dict:
        return self._call(prompt, json_schema, parse=lambda text: _parse_json(text))

    def _call(self, prompt: str, schema, parse=None):
        deadline = self._clock() + TOTAL_BUDGET_SECONDS
        last_error: Exception | None = None

        for model in self._models:
            for attempt in range(1, ATTEMPTS_PER_MODEL + 1):
                if self._clock() > deadline:
                    return self._give_up(last_error)
                try:
                    response = self._client.models.generate_content(
                        model=model,
                        contents=prompt,
                        config=types.GenerateContentConfig(
                            response_mime_type="application/json",
                            response_json_schema=schema if isinstance(schema, dict) else None,
                            response_schema=None if isinstance(schema, dict) else schema,
                        ),
                    )
                    if model != self.model:
                        logger.info("Script generated with fallback model %s", model)
                    result = parse(response.text) if parse else self._parse(response.text, schema)
                    self.last_model_used = model
                    return result
                except LLMInvalidOutputError:
                    raise  # a bad reply is not retried; the same prompt would likely fail again
                except genai_errors.APIError as exc:
                    logger.warning("Gemini %s error (attempt %s): %s", model, attempt, exc)
                    last_error = exc
                    if exc.code in (404, 429):
                        # Not available, or this model's quota is used up. Retrying the same
                        # model won't help, so try the next model straight away.
                        break
                    if not self._is_transient(exc):
                        # Bad request or auth problem: the same request fails everywhere.
                        return self._give_up(exc)
                except Exception as exc:  # network errors, timeouts
                    logger.warning("Gemini %s request failed (attempt %s): %s", model, attempt, exc)
                    last_error = exc

                if attempt < ATTEMPTS_PER_MODEL:
                    self._sleep(RETRY_WAIT_SECONDS)
            # move on to the next model

        return self._give_up(last_error)

    @staticmethod
    def _is_transient(exc: genai_errors.APIError) -> bool:
        return exc.code == 429 or (exc.code is not None and exc.code >= 500)

    @staticmethod
    def _give_up(last_error: Exception | None):
        if isinstance(last_error, genai_errors.APIError) and last_error.code == 429:
            raise LLMRateLimitedError("The AI service is busy. Please try again in a minute.")
        raise LLMUnavailableError(
            "The AI service is busy right now. Please wait a minute and try again."
        )

    @staticmethod
    def _parse(text: str | None, response_model: type[T]) -> T:
        if not text:
            raise LLMInvalidOutputError("The AI service returned an empty reply.")
        try:
            return response_model.model_validate_json(text)
        except ValidationError as exc:
            raise LLMInvalidOutputError(
                "The AI service returned a reply in an unexpected format. Please try again."
            ) from exc
