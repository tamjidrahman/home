"""The home API, with Home Assistant stood in at the HTTP boundary.

Readings are the ones taken from the house on 2026-12-13.
"""

import json
import os
import time
from pathlib import Path

import jwt
import pytest
from fastapi.routing import APIRoute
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
        self.no_reading = None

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
            entity_id = url.path.removeprefix("/api/states/")
            if self.no_reading:
                # Such an entity keeps its name and loses its readings.
                return response(200, {"state": self.no_reading, "attributes": {"friendly_name": entity_id}}, request=request)
            return response(200, state(entity_id), request=request)

        return HTTMock(handle)


def state(entity_id):
    domain, name = entity_id.split(".")
    if domain == "media_player":
        if name == "office":
            return {"state": "idle", "attributes": {"volume_level": 0.1, "is_volume_muted": False}}
        return {"state": "unavailable", "attributes": {"friendly_name": name}}
    if domain == "binary_sensor":
        return {"state": "on" if name == "back_door_sensor" else "off", "attributes": {"device_class": "door"}}
    if domain == "lock":
        return {"state": "unlocked", "attributes": {}}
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


# Intent: a signed-in person controls the home with the token the server keeps.
def test_a_sign_in_reads_with_the_server_token(ha):
    reply = http.get("/light/status?light=office", headers=sign_in())

    assert reply.status_code == 200
    assert reply.json()["office"]["brightness"] == 120
    assert {token for _, _, token, _ in ha.calls} == {SERVER_TOKEN}


# Intent: only a sign-in may use the server token.
@pytest.mark.parametrize(
    "headers",
    [
        {},
        {"Authorization": "Bearer "},
        {"Authorization": f"Bearer {SERVER_TOKEN}"},
        sign_in(secret="another-secret-" + "y" * 48),
        sign_in(audience="another-application"),
        sign_in(expires_in=-60),
        {"X-authentik-jwt": "not-a-token"},
    ],
    ids=["nothing", "empty bearer", "a Home Assistant token", "forged", "another application", "expired", "garbage"],
)
def test_anything_else_is_refused_before_home_assistant(ha, headers):
    reply = http.post("/light/on?light=office", headers=headers)

    assert reply.status_code == 401
    assert ha.calls == []


# Intent: the same, on every route and with no proxy in front. Caddy drops its
# sign-in block while Authentik is unhealthy, so the API cannot rely on it.
@pytest.mark.parametrize("headers", [{}, {"Authorization": "Bearer a-token"}], ids=["nothing", "bearer"])
def test_every_route_needs_a_sign_in(ha, headers):
    routes = [r for r in api.app.routes if r.path != "/health"]
    assert any(isinstance(r, APIRoute) for r in routes)

    open_routes = [
        r.path
        for r in routes
        if http.request(min(r.methods), r.path, headers=headers).status_code != 401
    ]

    assert open_routes == []
    assert ha.calls == []


# Intent: Nomad's health check has no sign-in to send.
def test_health_answers_without_a_sign_in(ha):
    assert http.get("/health").status_code == 200
    assert ha.calls == []


# Intent: only a sign-in may use the server token, whatever host the caller names.
# A server may build the request's address from that header.
def test_a_crafted_host_header_is_refused(ha):
    reply = http.post("/light/on?light=office", headers={"Host": "x/health?"})

    assert reply.status_code == 401
    assert ha.calls == []


@pytest.mark.parametrize("name", ["AUTHENTIK_CLIENT_ID", "AUTHENTIK_CLIENT_SECRET"])
def test_no_sign_in_is_accepted_until_authentik_is_configured(ha, monkeypatch, name):
    monkeypatch.delenv(name)

    assert http.get("/light/status", headers=sign_in()).status_code == 401
    assert ha.calls == []


# Intent: the same. A Nomad template writes "<no value>" for a missing Vault
# field, a key anyone can read in its documentation.
def test_a_placeholder_secret_signs_nothing(ha, monkeypatch):
    monkeypatch.setenv("AUTHENTIK_CLIENT_ID", "<no value>")
    monkeypatch.setenv("AUTHENTIK_CLIENT_SECRET", "<no value>")

    reply = http.get("/light/status", headers=sign_in(secret="<no value>", audience="<no value>"))

    assert reply.status_code == 401
    assert ha.calls == []


# Intent: a refused token is named.
def test_a_rejected_server_token_is_named(ha):
    ha.reject = True

    reply = http.get("/light/status", headers=sign_in())

    assert reply.status_code == 502
    assert reply.json() == {"detail": "Home Assistant refused the server's token"}


# Intent: the page can only warn that it cannot connect if the API says why.
def test_an_unreachable_home_assistant_is_named(ha):
    ha.down = True

    reply = http.get("/thermostat/status", headers=sign_in())

    assert reply.status_code == 502
    assert reply.json() == {"detail": "Home Assistant is not answering"}


# Intent: one unavailable device must not fail the status of the others.
def test_an_unavailable_speaker_does_not_fail_the_others(ha):
    reply = http.get("/speaker/status", headers=sign_in())

    assert reply.status_code == 200
    speakers = reply.json()
    assert speakers["office"]["volume"] == 10
    assert speakers["kitchen"]["status"] == "unavailable"
    assert speakers["kitchen"]["volume"] is None


# Intent: the page's brightness slider reaches the light.
def test_brightness_reaches_home_assistant(ha):
    reply = http.post("/light/set?light=office&brightness=128", headers=sign_in())

    assert reply.status_code == 200
    assert ha.calls == [
        ("POST", "/api/services/light/turn_on", SERVER_TOKEN, {"entity_id": "light.office", "brightness": 128})
    ]


# Intent: one unavailable device must not fail its status.
def test_an_unavailable_thermostat_is_reported(ha):
    ha.no_reading = "unavailable"

    reply = http.get("/thermostat/status", headers=sign_in())

    assert reply.status_code == 200
    assert reply.json()["thermostat"] == {"temperature": None, "target_temperature": None, "mode": "unavailable"}


# Intent: a door or lock with no reading is unavailable, never open or unlocked.
@pytest.mark.parametrize("word", ["unavailable", "unknown"])
def test_a_door_and_lock_with_no_reading_are_unavailable(ha, word):
    ha.no_reading = word

    reply = http.get("/door/status", headers=sign_in())

    assert reply.json() == {
        "back_door": {"state": "unavailable", "lock_status": "unavailable"},
        "front_door": {"state": "unavailable"},
    }


# Intent: only a missing reading is unavailable; an open door or lock still says so.
def test_a_door_and_lock_with_a_reading_keep_it(ha):
    reply = http.get("/door/status", headers=sign_in())

    assert reply.json() == {
        "back_door": {"state": "open", "lock_status": "unlocked"},
        "front_door": {"state": "closed"},
    }
