"""Google Gemini provider adapter."""
from typing import Tuple
from google import genai
from google.genai import types
from services.providers.base_provider import BaseLLMProvider


def _classify_error(exc: Exception) -> Tuple[str, str]:
    msg = str(exc).lower()
    if "api_key_invalid" in msg or "invalid api key" in msg or "401" in msg or "403" in msg:
        return "Invalid API key. Please check your API key and try again.", "invalid_key"
    if "quota" in msg or "429" in msg or "resource_exhausted" in msg:
        return "Provider rate limit or quota reached. Please check your account billing or try again later.", "rate_limit"
    if "not found" in msg or "404" in msg or "model" in msg and "unavailable" in msg:
        return "The selected model is not available for your account. Please choose another supported model.", "model_unavailable"
    return "Unable to connect to the AI provider. Please check your connection and try again.", "network_error"


class GeminiProvider(BaseLLMProvider):
    def __init__(self, api_key: str, model: str = "gemini-2.5-flash", base_url: str = ""):
        super().__init__(api_key, model, base_url)
        self._client = genai.Client(api_key=api_key)

    def generate(self, system_prompt: str, user_prompt: str) -> str:
        resp = self._client.models.generate_content(
            model=self.model,
            contents=user_prompt,
            config=types.GenerateContentConfig(
                system_instruction=system_prompt,
                temperature=0.2,
            ),
        )
        return (resp.text or "").strip()

    def test_connection(self) -> Tuple[bool, str, str]:
        try:
            self._client.models.generate_content(
                model=self.model,
                contents="Reply with OK",
            )
            return True, "API connection successful. Your selected AI provider is ready to use.", "none"
        except Exception as exc:
            msg, cat = _classify_error(exc)
            return False, msg, cat
