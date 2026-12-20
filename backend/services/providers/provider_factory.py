"""Provider Factory for Gemini, OpenAI, and DeepSeek."""
from typing import Dict, List
from services.providers.base_provider import BaseLLMProvider
from services.providers.gemini_provider import GeminiProvider
from services.providers.openai_compatible_provider import OpenAICompatibleProvider

PROVIDER_DEFAULTS: Dict[str, Dict] = {
    "deepseek": {
        "base_url": "https://api.deepseek.com",
        "default_model": "deepseek-chat",
        "models": ["deepseek-chat", "deepseek-reasoner"],
        "label": "DeepSeek",
    },
    "openai": {
        "base_url": "https://api.openai.com/v1",
        "default_model": "gpt-4.1-mini",
        "models": ["gpt-4.1", "gpt-4.1-mini", "gpt-4o-mini"],
        "label": "OpenAI",
    },
    "gemini": {
        "base_url": "https://generativelanguage.googleapis.com",
        "default_model": "gemini-2.5-flash",
        "models": ["gemini-2.5-flash", "gemini-2.5-pro", "gemini-2.0-flash"],
        "label": "Google Gemini",
    },
}


def get_supported_models() -> Dict[str, List[str]]:
    return {k: v["models"] for k, v in PROVIDER_DEFAULTS.items()}


def create_provider(provider: str, api_key: str, model: str = "", base_url: str = "") -> BaseLLMProvider:
    name = (provider or "deepseek").strip().lower()
    if name not in PROVIDER_DEFAULTS:
        raise ValueError(f"Unsupported AI provider: {provider}")
    meta = PROVIDER_DEFAULTS[name]
    chosen_model = (model or meta["default_model"]).strip()
    chosen_url = (base_url or meta["base_url"]).strip()

    if name == "gemini":
        return GeminiProvider(api_key=api_key, model=chosen_model, base_url=chosen_url)
    return OpenAICompatibleProvider(api_key=api_key, model=chosen_model, base_url=chosen_url)
