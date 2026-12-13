import os
from contextvars import ContextVar
from typing import Any

from requests import RequestException, request

# Context variable for per-request token (used by API). Falls back to
# SERVICE_HOMEASSISTANT_TOKEN — a long-lived service token used for CLI
# usage and at API server startup before any request has set the context.
_token_context: ContextVar[str | None] = ContextVar("ha_token", default=None)

URL = os.getenv("HOMEASSISTANT_URL", "http://homeassistant.local:8123") + "/api"


class HomeAssistantError(Exception):
    """Home Assistant did not give a usable answer."""


class TokenRefused(HomeAssistantError):
    def __init__(self, service_token: bool):
        owner = "the server's" if service_token else "this"
        super().__init__(f"Home Assistant refused {owner} token")
        self.service_token = service_token


def set_token(token: str):
    """Set the token for the current request context."""
    _token_context.set(token)


def get_token() -> str | None:
    """Get token from context or fall back to the service env var."""
    return _token_context.get() or os.getenv("SERVICE_HOMEASSISTANT_TOKEN")


def _call(method: str, path: str, data: dict | None = None) -> Any:
    token = get_token()
    if not token:
        raise ValueError("No Home Assistant token provided")

    headers = {"Authorization": f"Bearer {token}"}
    try:
        response = request(method, f"{URL}{path}", headers=headers, json=data, timeout=10)
    except RequestException as error:
        raise HomeAssistantError("Home Assistant is not answering") from error

    # A refused token comes back as plain text, so check before reading JSON.
    if response.status_code == 401:
        raise TokenRefused(service_token=_token_context.get() is None)
    if not response.ok:
        raise HomeAssistantError(f"Home Assistant answered {response.status_code}")

    return response.json()


def get_entity_status(entity_id: str) -> dict[str, Any]:
    return _call("GET", f"/states/{entity_id}")


def command_service(
    service: str, homeassistant_commandstr: str, data: dict
) -> dict[str, Any]:
    return _call("POST", f"/services/{service}/{homeassistant_commandstr}", data)
