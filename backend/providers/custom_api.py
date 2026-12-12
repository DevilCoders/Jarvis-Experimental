from .base import AssistantProvider


class CustomAPIProvider(AssistantProvider):
    """Extension point for explicit, opt-in API adapters. No transport is installed."""
