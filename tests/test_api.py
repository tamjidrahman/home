"""The home API, with Home Assistant stood in at the HTTP boundary.

Readings are the ones taken from the house on 2026-12-13.
"""

import json
import os
import time
from pathlib import Path

import jwt
import pytest
from httmock import HTTMock, all_requests, response
from requests.exceptions import ConnectionError

SERVER_TOKEN = "server-token"
CLIENT_ID = "home-client-id"
CLIENT_SECRET = "home-client-secret-" + "x" * 48

os.environ["HOME_CONFIG_PATH"] = str(Path(__file__).parent.parent / "config.toml")
os.environ["HOMEASSISTANT_URL"] = "http://ha.test"


class HomeAssistant:
    def __init__(self):
        self.calls = []
        self.reject = False
        self.down = False

    def __call__(self):
        @all_requests
        def handle(url, request):
            token = request.headers["Authorization"].removeprefix("Bearer ")
            body = json.loads(request.body) if request.body else None
            self.calls.append((request.method, url.path, token, body))
            if self.down:
                raise ConnectionError("refused")
            if self.reject:
                # Home Assistant refuses a bad token in plain text, not JSON.
                return response(401, "401: Unauthorized", request=request)
            if request.method == "POST":
                return response(200, [], request=request)
            return response(200, state(url.path.removeprefix("/api/states/")), request=request)

        return HTTMock(handle)


def state(entity_id):
    domain, name = entity_id.split(".")
    if domain == "media_player":
        if name == "office":
            return {"state": "idle", "attributes": {"volume_level": 0.1, "is_volume_muted": False}}
        return {"state": "unavailable", "attributes": {"friendly_name": name}}
    return {"state": "on", "attributes": {"brightness": 120}}


with HomeAssistant()():
    from fastapi.testclient import TestClient

    import api

http = TestClient(api.app, raise_server_exceptions=False)


@pytest.fixture(autouse=True)
def settings(monkeypatch):
    monkeypatch.setenv("SERVICE_HOMEASSISTANT_TOKEN", SERVER_TOKEN)
    monkeypatch.setenv("AUTHENTIK_CLIENT_ID", CLIENT_ID)
    monkeypatch.setenv("AUTHENTIK_CLIENT_SECRET", CLIENT_SECRET)


@pytest.fixture
def ha():
    stand_in = HomeAssistant()
    with stand_in():
        yield stand_in


def sign_in(secret=CLIENT_SECRET, audience=CLIENT_ID, expires_in=3600):
    """The header Authentik's forward auth adds: the provider's HS256 access token."""
    claims = {"aud": audience, "exp": int(time.time()) + expires_in, "preferred_username": "akadmin"}
    return {"X-authentik-jwt": jwt.encode(claims, secret, algorithm="HS256")}


# Intent: "allow login through authentik. once logged in, can use a server token."
def test_a_sign_in_reads_with_the_server_token(ha):
    reply = http.get("/light/status?light=office", headers=sign_in())

    assert reply.status_code == 200
    assert reply.json()["office"]["brightness"] == 120
    assert {token for _, _, token, _ in ha.calls} == {SERVER_TOKEN}


# Intent: the same words; only a sign-in may use the server token.
@pytest.mark.parametrize(
    "headers",
    [
        {},
        {"Authorization": "Bearer "},
        sign_in(secret="another-secret-" + "y" * 48),
        sign_in(audience="another-application"),
        sign_in(expires_in=-60),
        {"X-authentik-jwt": "not-a-token"},
    ],
    ids=["nothing", "empty bearer", "forged", "another application", "expired", "garbage"],
)
def test_anything_else_is_refused_before_home_assistant(ha, headers):
    reply = http.post("/light/on?light=office", headers=headers)

    assert reply.status_code == 401
    assert ha.calls == []


def test_no_sign_in_is_accepted_until_authentik_is_configured(ha, monkeypatch):
    monkeypatch.delenv("AUTHENTIK_CLIENT_SECRET")

    assert http.get("/light/status", headers=sign_in()).status_code == 401
    assert ha.calls == []


# Intent (SCR-32): a clear refusal for a bad token, readable by a browser.
def test_a_rejected_server_token_is_named(ha):
    ha.reject = True

    reply = http.get("/light/status", headers={**sign_in(), "Origin": "https://home.basha.cloud"})

    assert reply.status_code == 502
    assert reply.json() == {"detail": "Home Assistant refused the server's token"}
    assert reply.headers["access-control-allow-origin"] == "*"


def test_a_rejected_caller_token_is_refused(ha):
    ha.reject = True

    reply = http.get("/light/status", headers={"Authorization": "Bearer stale"})

    assert reply.status_code == 401
    assert reply.json() == {"detail": "Home Assistant refused this token"}


# Intent: "a plain warning when it cannot connect" needs the API to say so.
def test_an_unreachable_home_assistant_is_named(ha):
    ha.down = True

    reply = http.get("/thermostat/status", headers=sign_in())

    assert reply.status_code == 502
    assert reply.json() == {"detail": "Home Assistant is not answering"}


# Intent (SCR-32): survive an unavailable speaker.
def test_an_unavailable_speaker_does_not_fail_the_others(ha):
    reply = http.get("/speaker/status", headers=sign_in())

    assert reply.status_code == 200
    speakers = reply.json()
    assert speakers["office"]["volume"] == 10
    assert speakers["kitchen"]["status"] == "unavailable"
    assert speakers["kitchen"]["volume"] is None


# Intent (SCR-32): the page's brightness call, which the live API lacked.
def test_brightness_reaches_home_assistant(ha):
    reply = http.post("/light/set?light=office&brightness=128", headers=sign_in())

    assert reply.status_code == 200
    assert ha.calls == [
        ("POST", "/api/services/light/turn_on", SERVER_TOKEN, {"entity_id": "light.office", "brightness": 128})
    ]
