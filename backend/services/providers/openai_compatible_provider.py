"""OpenAI-compatible provider adapter (supports OpenAI and DeepSeek)."""
from typing import Tuple
import httpx
from services.providers.base_provider import BaseLLMProvider


def _classify_http_error(status_code: int, body_text: str) -> Tuple[str, str]:
    low = (body_text or "").lower()
    if status_code == 401 or "invalid_api_key" in low or "authentication" in low:
        return "Invalid API key. Please check your API key and try again.", "invalid_key"
    if status_code == 402 or "insufficient_balance" in low or "insufficient_quota" in low or "credit" in low:
        return (
            "Your API key is valid, but your account does not have sufficient credits or quota. "
            "Please check your provider account or billing.",
            "insufficient_credits",
        )
    if status_code == 404 or "model_not_found" in low or "does not exist" in low:
        return "The selected model is not available for your account. Please choose another supported model.", "model_unavailable"
    if status_code == 429:
        return "Provider rate limit reached. Please try again later.", "rate_limit"
    return "Unable to connect to the AI provider. Please check your connection and try again.", "network_error"


class OpenAICompatibleProvider(BaseLLMProvider):
    def generate(self, system_prompt: str, user_prompt: str) -> str:
        url = f"{self.base_url.rstrip('/')}/chat/completions"
        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
        }
        payload = {
            "model": self.model,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            "temperature": 0.2,
        }
        with httpx.Client(timeout=60) as client:
            resp = client.post(url, headers=headers, json=payload)
        if resp.status_code >= 400:
            msg, _ = _classify_http_error(resp.status_code, resp.text)
            raise RuntimeError(msg)
        data = resp.json()
        return (data["choices"][0]["message"]["content"] or "").strip()

    def test_connection(self) -> Tuple[bool, str, str]:
        try:
            url = f"{self.base_url.rstrip('/')}/chat/completions"
            headers = {
                "Authorization": f"Bearer {self.api_key}",
                "Content-Type": "application/json",
            }
            payload = {
                "model": self.model,
                "messages": [{"role": "user", "content": "Reply with OK"}],
                "max_tokens": 5,
            }
            with httpx.Client(timeout=20) as client:
                resp = client.post(url, headers=headers, json=payload)
            if resp.status_code == 200:
                return True, "API connection successful. Your selected AI provider is ready to use.", "none"
            msg, cat = _classify_http_error(resp.status_code, resp.text)
            return False, msg, cat
        except Exception:
            return False, "Unable to connect to the AI provider. Please check your connection and try again.", "network_error"
