"""Base interface for all dynamic LLM providers."""
from abc import ABC, abstractmethod
from typing import Tuple


class BaseLLMProvider(ABC):
    def __init__(self, api_key: str, model: str, base_url: str = ""):
        self.api_key = api_key
        self.model = model
        self.base_url = base_url

    @abstractmethod
    def generate(self, system_prompt: str, user_prompt: str) -> str:
        """Generate a completion string from system and user prompts."""

    @abstractmethod
    def test_connection(self) -> Tuple[bool, str, str]:
        """
        Validate credentials and model availability.
        Returns: (ok, user_friendly_message, error_category)
        """
