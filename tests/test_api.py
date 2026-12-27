"""The home API, with Home Assistant stood in at the HTTP boundary.

Readings are the ones taken from the house on 2026-12-13.
"""

import gzip
import io
import json
import os
import time
from pathlib import Path
from urllib.error import URLError

import jwt
import pytest
import toml
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi.routing import APIRoute
from httmock import HTTMock, all_requests, response
from requests.exceptions import ConnectionError

SERVER_TOKEN = "server-token"
CLIENT_ID = "home-client-id"
CLIENT_SECRET = "home-client-secret-" + "x" * 48

os.environ["HOME_CONFIG_PATH"] = str(Path(__file__).parent.parent / "config.toml")
os.environ["HOMEASSISTANT_URL"] = "http://ha.test"
os.environ["MCP_URL"] = "https://public.test/mcp"
os.environ["MCP_OIDC_ISSUER"] = "https://sso.test/application/o/home-mcp/"

# Every entity Home Assistant lists for the house, as the device list names them.
CONFIG = toml.load(os.environ["HOME_CONFIG_PATH"])
ENTITIES = [
    *(light[key] for light in CONFIG["lights"] for key in ("entity_id", "automation")),
    CONFIG["adaptive_lighting"]["entity_id"],
    CONFIG["adaptive_lighting"]["sleep_entity_id"],
    *(speaker["entity_id"] for speaker in CONFIG["speakers"]),
    CONFIG["thermostat"]["entity_id"],
    CONFIG["vacuum"]["entity_id"],
    CONFIG["vacuum"]["map_id"],
    *(door[key] for door in CONFIG["doors"] for key in ("entity_id", "lock_id") if key in door),
]


# Two rooms of 3 m by 3 m, side by side, on the vacuum's 5 cm grid.
SCAN = {
    "size": [0, 0, 25, 25, 120, 60, 50],
    "segments": [[1, 1500, 1500, 0, "a2l0Y2hlbg=="], [2, 4500, 1500, 0, "b2ZmaWNl"]],
    "data": {
        "1": [n for y in range(60) for n in (0, y, 60)],
        "2": [n for y in range(60) for n in (60, y, 60)],
    },
    "active_segments": [2],
    "charger_position": [300, 0, 90],
    "robot_position": [4500, 2400, 0],
}


class HomeAssistant:
    def __init__(self):
        self.calls = []
        self.reject = False
        self.down = False
        self.no_reading = None
        # What differs from state() for one entity; None leaves it out of the list.
        self.changed = {}
        self.scan = SCAN
        self.queue = []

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
            if url.path == "/api/services/sonos/get_queue":
                if url.query != "return_response":
                    return response(400, {"message": "Service call requires responses"}, request=request)
                answer = {body["entity_id"]: self.queue}
                return response(200, {"changed_states": [], "service_response": answer}, request=request)
            if request.method == "POST":
                return response(200, [], request=request)
            if url.path.startswith("/api/camera_map_data_proxy/"):
                return response(200, gzip.compress(json.dumps(self.scan).encode()), request=request)
            if url.path == "/api/states":
                listed = [e for e in dict.fromkeys(ENTITIES) if self.changed.get(e, {}) is not None]
                return response(200, [{"entity_id": e, **self.read(e)} for e in listed], request=request)
            entity_id = url.path.removeprefix("/api/states/")
            return response(200, self.read(entity_id), request=request)

        return HTTMock(handle)

    def read(self, entity_id):
        if self.no_reading:
            # Such an entity keeps its name and loses its readings.
            return {"state": self.no_reading, "attributes": {"friendly_name": entity_id}}
        return self.changed.get(entity_id) or state(entity_id)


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
    # test_mcp.py tests the way in that Claude has.
    routes = [r for r in api.app.routes if r.path not in ("/health", api.MCP_PATH, api.MCP_METADATA_PATH)]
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


HOUSE = {"Host": "api.house.test", "X-Home-Request": "1"}


# Intent: at home, nobody has to sign in.
def test_the_house_needs_no_sign_in(ha, monkeypatch):
    monkeypatch.setenv("HOUSE_NAMES", "api.house.test")

    assert http.post("/light/on?light=office", headers=HOUSE).status_code == 200
    assert {token for _, _, token, _ in ha.calls} == {SERVER_TOKEN}


# Intent: nothing from the internet, and no other website open at home, counts as the house.
@pytest.mark.parametrize(
    "change",
    [
        {"X-Home-Request": None},
        {"Host": "elsewhere.test"},
        {"Host": "api.house.test.elsewhere.test"},
        {"Host": "192.168.50.232:21000"},
        {"Host": ""},
        {"Host": "elsewhere.test", "X-Forwarded-Host": "api.house.test"},
    ],
    ids=["another website", "another name", "a longer name", "the port itself", "no name", "a forwarded name"],
)
def test_only_the_house_goes_without(ha, monkeypatch, change):
    monkeypatch.setenv("HOUSE_NAMES", "api.house.test")
    headers = {name: value for name, value in {**HOUSE, **change}.items() if value is not None}

    assert http.post("/light/on?light=office", headers=headers).status_code == 401
    assert ha.calls == []


# Intent: the internet reaches Claude's way in and nothing more.
def test_the_public_name_is_not_the_house(ha, monkeypatch):
    monkeypatch.setenv("HOUSE_NAMES", "api.house.test")

    assert http.post("/light/on?light=office", headers={**HOUSE, "Host": "public.test"}).status_code == 404
    assert http.post(api.MCP_PATH, headers=HOUSE).status_code == 404
    assert ha.calls == []


# Intent: a website cannot ask the browser for permission to send the header.
def test_no_other_website_gets_permission(ha, monkeypatch):
    monkeypatch.setenv("HOUSE_NAMES", "api.house.test")
    asked = {"Host": "api.house.test", "Origin": "https://elsewhere.test", "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "x-home-request"}

    reply = http.options("/light/on", headers=asked)

    assert reply.status_code == 401
    assert "access-control-allow-origin" not in reply.headers


def test_no_house_is_known_until_it_is_named(ha, monkeypatch):
    monkeypatch.delenv("HOUSE_NAMES", raising=False)

    for host in ("", "api.house.test"):
        assert http.post("/light/on?light=office", headers={**HOUSE, "Host": host}).status_code == 401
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


# Intent: an app can change how warm a light is, within what that light can do.
def test_the_color_temperature_reaches_the_light(ha):
    reply = http.post("/light/set_color_temp?light=office&kelvin=2700", headers=sign_in())

    assert reply.status_code == 200
    assert ha.calls == [
        ("POST", "/api/services/light/turn_on", SERVER_TOKEN, {"entity_id": "light.office", "color_temp_kelvin": 2700})
    ]


def test_the_home_gives_each_light_its_color_temperature(ha):
    readings = {"color_temp_kelvin": 2202, "min_color_temp_kelvin": 2202, "max_color_temp_kelvin": 6535}
    ha.changed = {
        "light.office": {"state": "on", "attributes": {"brightness": 120, **readings}},
        "light.entryway": {"state": "on", "attributes": {"supported_color_modes": ["onoff"]}},
    }

    lights = http.get("/home", headers=sign_in()).json()["light"]

    assert {key: lights["office"][key] for key in readings} == readings
    assert {key: lights["entryway"][key] for key in readings} == dict.fromkeys(readings)


# Intent: an app can stop Adaptive Lighting from changing a light someone has set.
@pytest.mark.parametrize("command", ["on", "off"])
def test_adaptive_lighting_is_switched_for_the_house(ha, command):
    assert http.post(f"/adaptive_lighting/{command}", headers=sign_in()).status_code == 200
    assert ha.calls == [
        ("POST", f"/api/services/switch/turn_{command}", SERVER_TOKEN, {"entity_id": "switch.adaptive_lighting_adaptive_lighting"})
    ]


@pytest.mark.parametrize("word", ["on", "off", "unavailable"])
def test_the_home_says_whether_adaptive_lighting_is_on(ha, word):
    ha.changed = {"switch.adaptive_lighting_adaptive_lighting": {"state": word, "attributes": {}}}

    assert http.get("/home", headers=sign_in()).json()["adaptive_lighting"]["house"]["status"] == word


# Intent: sleep mode is a switch of its own beside Adaptive Lighting's.
@pytest.mark.parametrize(("command", "service"), [("enable_sleepmode", "turn_on"), ("disable_sleepmode", "turn_off")])
def test_sleep_mode_is_switched_for_the_house(ha, command, service):
    assert http.post(f"/adaptive_lighting/{command}", headers=sign_in()).status_code == 200
    assert ha.calls == [
        ("POST", f"/api/services/switch/{service}", SERVER_TOKEN, {"entity_id": "switch.adaptive_lighting_sleep_mode_adaptive_lighting"})
    ]


@pytest.mark.parametrize("word", ["on", "off", "unavailable"])
def test_the_home_says_whether_sleep_mode_is_on(ha, word):
    ha.changed = {
        "switch.adaptive_lighting_adaptive_lighting": {"state": "on", "attributes": {}},
        "switch.adaptive_lighting_sleep_mode_adaptive_lighting": {"state": word, "attributes": {}},
    }

    assert http.get("/home", headers=sign_in()).json()["adaptive_lighting"] == {"house": {"status": "on", "sleep_status": word}}


# Intent: the page's brightness slider reaches the light.
def test_brightness_reaches_home_assistant(ha):
    reply = http.post("/light/set?light=office&brightness=128", headers=sign_in())

    assert reply.status_code == 200
    assert ha.calls == [
        ("POST", "/api/services/light/turn_on", SERVER_TOKEN, {"entity_id": "light.office", "brightness": 128})
    ]


# Intent: the captain's choice that the page moves the low and the high of a
# heat-and-cool range. Home Assistant takes the two only together.
def test_a_range_reaches_home_assistant(ha):
    reply = http.post("/thermostat/set_range?thermostat=thermostat&low=67&high=74", headers=sign_in())

    assert reply.status_code == 200
    assert ha.calls == [
        (
            "POST",
            "/api/services/climate/set_temperature",
            SERVER_TOKEN,
            {"entity_id": "climate.nest_learning_thermostat_4th_gen_thermostat", "target_temp_low": 67, "target_temp_high": 74},
        )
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


# Intent: the page reads the whole home with one Home Assistant request.
def test_the_home_is_one_read(ha):
    reply = http.get("/home", headers=sign_in())

    assert reply.status_code == 200
    assert [(method, path) for method, path, _, _ in ha.calls] == [("GET", "/api/states")]
    home = reply.json()
    assert {kind: len(devices) for kind, devices in home.items()} == {
        "light": 6, "adaptive_lighting": 1, "speaker": 4, "thermostat": 1, "vacuum": 1, "door": 2
    }
    assert home["light"]["office"]["brightness"] == 120
    assert home["door"] == {
        "back_door": {"state": "open", "lock_status": "unlocked"},
        "front_door": {"state": "closed"},
    }


# Intent: one silent device never hides another, whether Home Assistant lists it
# as unavailable or no longer lists it at all.
def test_a_missing_device_hides_no_other(ha):
    ha.changed = {"light.office": None, "lock.aqara_smart_lock_u200_lock": None}

    reply = http.get("/home", headers=sign_in())

    assert reply.status_code == 200
    home = reply.json()
    assert home["light"]["office"]["status"] == "unavailable"
    assert home["light"]["kitchen"]["status"] == "on"
    assert home["door"]["back_door"] == {"state": "open", "lock_status": "unavailable"}
    assert home["speaker"]["office"]["volume"] == 10


# Intent: a door or lock with no reading is unavailable, never open or unlocked.
@pytest.mark.parametrize("word", ["unavailable", "unknown"])
def test_the_home_reads_no_reading_as_unavailable(ha, word):
    ha.no_reading = word

    reply = http.get("/home", headers=sign_in())

    assert reply.json()["door"] == {
        "back_door": {"state": "unavailable", "lock_status": "unavailable"},
        "front_door": {"state": "unavailable"},
    }


# Intent: volumes are whole numbers, and music is sent once per speaker group,
# so each speaker says which group it is in.
def test_speakers_say_their_group_and_a_whole_volume(ha):
    grouped = {
        "state": "playing",
        "attributes": {
            "volume_level": 0.28,
            "group_members": ["media_player.kitchen", "media_player.living_room"],
        },
    }
    ha.changed = {"media_player.kitchen": grouped, "media_player.living_room": grouped}

    speakers = http.get("/home", headers=sign_in()).json()["speaker"]

    assert speakers["living_room"]["group"] == speakers["kitchen"]["group"] == "kitchen"
    assert speakers["office"]["group"] == "office"
    assert json.dumps(speakers["kitchen"]["volume"]) == "28"


# Intent: in heat-and-cool mode the page shows the low and the high.
def test_a_heat_and_cool_thermostat_reports_its_range(ha):
    ha.changed = {
        "climate.nest_learning_thermostat_4th_gen_thermostat": {
            "state": "heat_cool",
            "attributes": {
                "current_temperature": 71,
                "temperature": None,
                "target_temp_low": 68,
                "target_temp_high": 75,
                "hvac_action": "idle",
            },
        }
    }

    thermostat = http.get("/home", headers=sign_in()).json()["thermostat"]["thermostat"]

    assert (thermostat["target_temperature_low"], thermostat["target_temperature_high"]) == (68, 75)
    assert thermostat["action"] == "idle"


ISSUER = "https://sso.test/application/o/home-mobile/"
PHONE_CLIENT = "home-mobile"
PHONE_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
OTHER_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)


class Authentik:
    """Authentik's published keys, stood in at the HTTP boundary."""

    def __init__(self):
        self.down = False
        self.reads = 0

    def open(self, request, **_):
        self.reads += 1
        assert request.full_url in (f"{ISSUER}jwks/", f"{os.environ['MCP_OIDC_ISSUER']}jwks/")
        if self.down:
            raise URLError("refused")
        key = jwt.algorithms.RSAAlgorithm.to_jwk(PHONE_KEY.public_key(), as_dict=True)
        return io.BytesIO(json.dumps({"keys": [{**key, "kid": "house", "use": "sig", "alg": "RS256"}]}).encode())


@pytest.fixture
def authentik(monkeypatch):
    monkeypatch.setenv("PHONE_OIDC_ISSUER", ISSUER)
    monkeypatch.setenv("PHONE_OIDC_CLIENT_ID", PHONE_CLIENT)
    stand_in = Authentik()
    monkeypatch.setattr("urllib.request.OpenerDirector.open", stand_in.open)
    api._signing_keys.cache_clear()
    return stand_in


def phone(key=PHONE_KEY, algorithm="RS256", audience=PHONE_CLIENT, issuer=ISSUER, expires_in=3600, kid="house"):
    claims = {"aud": audience, "iss": issuer, "exp": int(time.time()) + expires_in}
    return {"Authorization": f"Bearer {jwt.encode(claims, key, algorithm=algorithm, headers={'kid': kid})}"}


# Intent: someone signed in on the phone controls the home, with no Home Assistant token.
def test_a_phone_sign_in_uses_the_server_token(ha, authentik):
    for _ in range(3):
        assert http.get("/home", headers=phone()).status_code == 200

    assert {token for _, _, token, _ in ha.calls} == {SERVER_TOKEN}
    assert authentik.reads == 1


# Intent: only a token Authentik issued to the phone app, and that still holds, is a sign-in.
@pytest.mark.parametrize(
    "headers",
    [
        phone(key=OTHER_KEY),
        phone(key=OTHER_KEY, kid="unlisted"),
        phone(audience="another-application"),
        phone(issuer="https://sso.test/application/o/another/"),
        phone(expires_in=-60),
        phone(key=CLIENT_SECRET, algorithm="HS256"),
        phone(key=None, algorithm="none"),
        {"Authorization": "Bearer not-a-token"},
        {"Authorization": "Bearer"},
        {"Authorization": phone()["Authorization"].replace("Bearer", "Basic")},
    ],
    ids=["forged", "unlisted key", "another app", "another issuer", "expired", "shared secret", "unsigned", "garbage", "empty", "not bearer"],
)
def test_any_other_bearer_is_refused(ha, authentik, headers):
    assert http.post("/light/on?light=office", headers=headers).status_code == 401
    assert ha.calls == []


# Intent: the phone keeps its sign-in when the house cannot check it, and nothing gets in meanwhile.
def test_an_unreachable_authentik_is_not_a_refusal(ha, authentik):
    authentik.down = True

    reply = http.get("/home", headers=phone())

    assert (reply.status_code, reply.json()) == (503, {"detail": "Authentik is not answering"})
    assert ha.calls == []


# Intent: the page signs in without the phone's keys.
def test_the_page_does_not_wait_on_the_phones_keys(ha, authentik):
    authentik.down = True

    assert http.get("/home", headers=sign_in()).status_code == 200
    assert authentik.reads == 0


@pytest.mark.parametrize("name", ["PHONE_OIDC_ISSUER", "PHONE_OIDC_CLIENT_ID"])
def test_no_phone_is_accepted_until_it_is_configured(ha, authentik, monkeypatch, name):
    monkeypatch.delenv(name)

    assert http.get("/home", headers=phone()).status_code == 401
    assert ha.calls == []


# Intent: the phone offers only what the vacuum can do.
@pytest.mark.parametrize("features, can_pause, can_return", [(4 | 16, True, True), (8, False, False), (None, False, False)])
def test_the_vacuum_says_what_it_can_do(ha, features, can_pause, can_return):
    ha.changed = {"vacuum.x40_ultra": {"state": "docked", "attributes": {"supported_features": features}}}

    vacuum = http.get("/home", headers=sign_in()).json()["vacuum"]["vacuum.x40_ultra"]

    assert (vacuum["can_pause"], vacuum["can_return"]) == (can_pause, can_return)


@pytest.mark.parametrize("command, service", [("pause", "pause"), ("return_home", "return_to_base")])
def test_the_vacuum_pauses_and_goes_home(ha, command, service):
    assert http.post(f"/vacuum/{command}", headers=sign_in()).status_code == 200
    assert [path for method, path, _, _ in ha.calls if method == "POST"] == [f"/api/services/vacuum/{service}"]


# Intent: the phone fetches the map again only when there is a new one.
@pytest.mark.parametrize("word, drawn", [("2026-12-26 22:25:42", "2026-12-26 22:25:42"), ("unavailable", None), ("unknown", None)])
def test_the_home_says_when_the_map_was_drawn(ha, word, drawn):
    ha.changed = {"camera.x40_ultra_map": {"state": word, "attributes": {}}}

    vacuum = http.get("/home", headers=sign_in()).json()["vacuum"]["vacuum.x40_ultra"]

    assert vacuum["map_drawn"] == drawn


# Intent: the phone draws the rooms where they are, and names them clear of the dock.
def test_the_map_gives_the_rooms_and_where_the_vacuum_is(ha):
    reply = http.get("/vacuum/vacuum.x40_ultra/map", headers=sign_in())

    assert reply.status_code == 200
    assert reply.headers["cache-control"] == "no-store"
    assert [(path, token) for _, path, token, _ in ha.calls] == [
        ("/api/camera_map_data_proxy/camera.x40_ultra_map", SERVER_TOKEN)
    ]
    plan = reply.json()
    assert (plan["width"], plan["height"]) == (20, 10)
    assert plan["dock"] == [1, 10]
    assert plan["vacuum"] == [15, 2]
    assert plan["rooms"] == [
        {
            "name": "kitchen",
            "outline": [[0, 0], [10, 0], [10, 10], [0, 10]],
            "label": {"x": 5, "y": 4.5, "width": 10},
            "in_job": False,
        },
        {
            "name": "office",
            "outline": [[10, 0], [20, 0], [20, 10], [10, 10]],
            "label": {"x": 15, "y": 5, "width": 10},
            "in_job": True,
        },
    ]


# Intent: clutter in the scan does not change how a room is drawn.
def test_the_map_leaves_out_furniture_and_scraps(ha):
    def cut(y):
        # A table in the middle and a chair against the left wall.
        if 20 <= y < 40:
            return (0, y, 20, 40, y, 20)
        return (8, y, 52) if 5 <= y < 12 else (0, y, 60)

    clean = http.get("/vacuum/vacuum.x40_ultra/map", headers=sign_in()).json()
    ha.scan = {**SCAN, "data": {**SCAN["data"], "1": [n for y in range(60) for n in cut(y)]}}

    assert http.get("/vacuum/vacuum.x40_ultra/map", headers=sign_in()).json() == clean


# Intent: a Dreame update that changes the scan costs the map, not the page.
@pytest.mark.parametrize("scan", [{}, {**SCAN, "data": {}}, {**SCAN, "segments": None}, {**SCAN, "size": []}, []])
def test_a_scan_it_cannot_read_gives_no_map(ha, scan):
    ha.scan = scan

    assert http.get("/vacuum/vacuum.x40_ultra/map", headers=sign_in()).status_code == 502


# Intent: the inside of the house is shown only to someone signed in, and only the map's own camera.
def test_the_map_needs_a_sign_in_and_a_known_vacuum(ha):
    assert http.get("/vacuum/vacuum.x40_ultra/map").status_code == 401
    assert http.get("/vacuum/camera.front_door/map", headers=sign_in()).status_code == 404
    assert ha.calls == []


def test_a_silent_home_assistant_gives_no_map(ha):
    ha.down = True

    assert http.get("/vacuum/vacuum.x40_ultra/map", headers=sign_in()).status_code == 502


# Intent: a pick on the phone plays on the speaker it was meant for.
@pytest.mark.parametrize("params, enqueue", [({}, "replace"), ({"enqueue": "next"}, "next"), ({"enqueue": "add"}, "add")])
def test_a_spotify_pick_reaches_the_speaker(ha, params, enqueue):
    uri = "spotify:track:" + "a" * 22

    reply = http.post("/speaker/play_spotify", params={"speaker": "office", "uri": uri, **params}, headers=sign_in())

    assert reply.status_code == 200
    body = {"entity_id": "media_player.office", "media_content_type": "music", "media_content_id": uri, "enqueue": enqueue}
    assert ha.calls == [("POST", "/api/services/media_player/play_media", SERVER_TOKEN, body)]


@pytest.mark.parametrize("uri", ["", "http://elsewhere.test/a.mp3", "spotify:track:short", f"spotify:user:{'a' * 22}"])
def test_a_speaker_plays_nothing_else(ha, uri):
    reply = http.post("/speaker/play_spotify", params={"speaker": "office", "uri": uri}, headers=sign_in())

    assert reply.status_code == 422
    assert ha.calls == []


def test_a_speaker_queues_in_no_other_way(ha):
    params = {"speaker": "office", "uri": "spotify:track:" + "a" * 22, "enqueue": "later"}

    assert http.post("/speaker/play_spotify", params=params, headers=sign_in()).status_code == 422
    assert ha.calls == []


def queued(*titles):
    return [
        {"media_title": t, "media_artist": f"by {t}", "media_album_name": None, "media_content_id": f"x-sonos-spotify:{t}"}
        for t in titles
    ]


def on_song(position, **attributes):
    return {"media_player.office": {"state": "playing", "attributes": {"queue_position": position, **attributes}}}


def read_queue(speaker="office"):
    return http.get("/music/queue", params={"speaker": speaker}, headers=sign_in())


# Intent: the list starts after the song that is on, and each song says where it is.
def test_the_queue_is_what_plays_after_this_song(ha):
    ha.changed = on_song(2)
    ha.queue = queued("a", "b", "c", "d")

    assert read_queue().json() == {
        "total": 2,
        "songs": [
            {"index": 2, "uri": "x-sonos-spotify:c", "title": "c", "by": "by c"},
            {"index": 3, "uri": "x-sonos-spotify:d", "title": "d", "by": "by d"},
        ],
    }


def test_a_long_queue_is_cut_and_says_its_length(ha):
    ha.changed = on_song(1)
    ha.queue = queued(*map(str, range(301)))

    queue = read_queue().json()

    assert queue["total"] == 300
    assert len(queue["songs"]) == 100


# Intent: a queue left over from before is not what plays next in Spotify's own app.
def test_music_from_elsewhere_has_no_queue(ha):
    ha.changed = on_song(1, source="Spotify Connect")
    ha.queue = queued("a", "b")

    assert read_queue().json() == {"total": 0, "songs": []}
    assert http.get("/home", headers=sign_in()).json()["speaker"]["office"]["queue_position"] is None


def test_no_queue_for_an_unknown_speaker(ha):
    assert read_queue("garage").status_code == 404
    assert ha.calls == []


@pytest.mark.parametrize("command, service", [("queue_play", "play_queue"), ("queue_remove", "remove_from_queue")])
def test_a_song_in_the_queue_is_played_or_removed(ha, command, service):
    ha.queue = queued("a", "b", "c")
    params = {"speaker": "office", "index": 2, "uri": "x-sonos-spotify:c"}

    assert http.post(f"/speaker/{command}", params=params, headers=sign_in()).status_code == 200
    body = {"entity_id": "media_player.office", "queue_position": 2}
    assert ha.calls[-1] == ("POST", f"/api/services/sonos/{service}", SERVER_TOKEN, body)


# Intent: a stale list never removes or plays the wrong song.
@pytest.mark.parametrize("command", ["queue_play", "queue_remove"])
@pytest.mark.parametrize("index", [-1, 1, 3])
def test_a_song_that_has_moved_is_left_alone(ha, command, index):
    ha.queue = queued("a", "b", "c")
    params = {"speaker": "office", "index": index, "uri": "x-sonos-spotify:c"}

    assert http.post(f"/speaker/{command}", params=params, headers=sign_in()).status_code == 409
    assert [path for _, path, _, _ in ha.calls] == ["/api/services/sonos/get_queue"]


def clear_queue():
    return http.post("/speaker/queue_clear", params={"speaker": "office"}, headers=sign_in())


def removed(ha):
    return [body["queue_position"] for _, path, _, body in ha.calls if path == "/api/services/sonos/remove_from_queue"]


# Intent: the song that is on, and those already played, stay.
def test_clearing_the_queue_takes_out_only_what_is_next(ha):
    ha.changed = on_song(2)
    ha.queue = queued("a", "b", "c", "d")

    assert clear_queue().json() == {"office": 2}
    assert removed(ha) == [3, 2]
    assert not any("clear_playlist" in path for _, path, _, _ in ha.calls)


@pytest.mark.parametrize("changed", [{}, on_song(1, source="Spotify Connect"), on_song(2)])
def test_clearing_with_nothing_next_removes_nothing(ha, changed):
    ha.changed = changed
    ha.queue = queued("a", "b")

    assert clear_queue().json() == {"office": 0}
    assert removed(ha) == []


# Intent: a song that comes on during a long clear is not cut off.
def test_clearing_stops_at_a_song_that_has_come_on(ha, monkeypatch):
    ha.queue = queued("a", "b", "c")
    readings = iter([1, 1, 2])
    monkeypatch.setattr("homeassistant.client.get_entity_status", lambda _: on_song(next(readings))["media_player.office"])

    assert clear_queue().json() == {"office": 1}
    assert removed(ha) == [2]


@pytest.mark.parametrize("shuffle", [True, False])
def test_shuffle_reaches_the_speaker(ha, shuffle):
    params = {"speaker": "office", "shuffle": str(shuffle).lower()}

    assert http.post("/speaker/shuffle_set", params=params, headers=sign_in()).status_code == 200
    body = {"entity_id": "media_player.office", "shuffle": shuffle}
    assert ha.calls == [("POST", "/api/services/media_player/shuffle_set", SERVER_TOKEN, body)]
