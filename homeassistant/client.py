import gzip
import json
import os
from typing import Any

from requests import RequestException, Response, Session

URL = os.getenv("HOMEASSISTANT_URL", "http://homeassistant.local:8123") + "/api"

# Reused so a request does not look the name up again: the page reads every 2
# seconds, and the house's DNS server refuses a machine that asks too often.
session = Session()


class HomeAssistantError(Exception):
    """Home Assistant did not give a usable answer."""


def _send(method: str, path: str, data: dict | None = None, timeout: float = 10) -> Response:
    # A long-lived token the API and the home command hold themselves.
    token = os.getenv("SERVICE_HOMEASSISTANT_TOKEN")
    if not token:
        raise ValueError("No Home Assistant token provided")

    headers = {"Authorization": f"Bearer {token}"}
    try:
        response = session.request(method, f"{URL}{path}", headers=headers, json=data, timeout=timeout)
    except RequestException as error:
        raise HomeAssistantError("Home Assistant is not answering") from error

    # A refused token comes back as plain text, so check before reading JSON.
    if response.status_code == 401:
        raise HomeAssistantError("Home Assistant refused the server's token")
    if not response.ok:
        raise HomeAssistantError(f"Home Assistant answered {response.status_code}")

    return response


def _call(method: str, path: str, data: dict | None = None, timeout: float = 10) -> Any:
    return _send(method, path, data, timeout).json()


def get_entity_status(entity_id: str) -> dict[str, Any]:
    return _call("GET", f"/states/{entity_id}")


def get_states() -> dict[str, dict[str, Any]]:
    """Every entity's state by id, in one read."""
    # The page calls Home Assistant unreachable after 5 seconds without an answer,
    # so this gives up sooner and the page can say which part is silent.
    return {state["entity_id"]: state for state in _call("GET", "/states", timeout=2.5)}


def get_vacuum_scan(map_id: str) -> dict[str, Any]:
    """What the Dreame integration draws its map picture from."""
    content = _send("GET", f"/camera_map_data_proxy/{map_id}").content
    # The integration compresses its answer without always saying so.
    return json.loads(gzip.decompress(content) if content.startswith(b"\x1f\x8b") else content)


def ask_service(service: str, command: str, data: dict) -> dict[str, Any]:
    """A service that answers rather than acts, by entity id."""
    return _call("POST", f"/services/{service}/{command}?return_response", data)["service_response"]


def command_service(
    service: str, homeassistant_commandstr: str, data: dict
) -> dict[str, Any]:
    return _call("POST", f"/services/{service}/{homeassistant_commandstr}", data)
