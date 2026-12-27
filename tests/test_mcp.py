"""Claude's way in, the only part of the API that is on the internet."""

import json

import pytest
from fastapi.testclient import TestClient
from test_api import CLIENT_SECRET, OTHER_KEY, SERVER_TOKEN, api, authentik, ha, on_song, phone, queued, settings, sign_in  # noqa: F401

CLAUDE = "home-mcp"
ISSUER = "https://sso.test/application/o/home-mcp/"
METADATA = "/.well-known/oauth-protected-resource/mcp"


@pytest.fixture(autouse=True)
def client_id(monkeypatch):
    monkeypatch.setenv("MCP_OIDC_CLIENT_ID", CLAUDE)


@pytest.fixture(scope="module")
def public():
    with TestClient(api.app, base_url="https://public.test", raise_server_exceptions=False) as client:
        yield client


def claude(**changes):
    return phone(**{"audience": CLAUDE, "issuer": ISSUER, **changes})


def ask(client, method, params=None, headers=None):
    return client.post(
        "/mcp",
        json={"jsonrpc": "2.0", "id": 1, "method": method, "params": params or {}},
        headers={"Accept": "application/json, text/event-stream", "MCP-Protocol-Version": "2025-06-18", **(claude() if headers is None else headers)},
    )


def use(client, tool, **arguments):
    reply = ask(client, "tools/call", {"name": tool, "arguments": arguments})
    assert reply.status_code == 200
    return reply.json()["result"]


def sent(ha):
    return [(path.removeprefix("/api/services/"), body) for method, path, _, body in ha.calls if method == "POST"]


# Intent: of the whole API, the internet reaches Claude's way in and nothing else,
# whoever is signed in.
@pytest.mark.parametrize("host", ["public.test", "PUBLIC.test", "public.test.", "public.test:443"])
@pytest.mark.parametrize("headers", [{}, sign_in(), claude()], ids=["nobody", "the page", "claude"])
def test_the_public_name_serves_nothing_else(ha, authentik, public, host, headers):
    paths = {r.path for r in api.app.routes} - {api.MCP_PATH, api.MCP_METADATA_PATH}
    assert {"/home", "/health", "/docs", "/light/on"} <= paths

    for path in paths | {"/mcp/", "/mcp/home", "//home"}:
        for method in ("GET", "POST"):
            assert public.request(method, f"https://public.test{path}", headers={**headers, "Host": host}).status_code == 404, path
    assert ha.calls == []


# Intent: Claude's sign-in opens Claude's tools and no other part of the API.
def test_claudes_sign_in_opens_nothing_else(ha, authentik):
    inside = TestClient(api.app, raise_server_exceptions=False)

    assert inside.get("/home", headers=claude()).status_code == 401
    assert ask(inside, "tools/list").status_code == 404
    assert ha.calls == []


# Intent: only a token Authentik issued to Claude, and that still holds, is a sign-in.
@pytest.mark.parametrize(
    "headers",
    [
        {},
        sign_in(),
        phone(),
        claude(key=OTHER_KEY),
        claude(audience="home-mobile"),
        claude(issuer="https://sso.test/application/o/home-mobile/"),
        claude(expires_in=-60),
        claude(key=CLIENT_SECRET, algorithm="HS256"),
        claude(key=None, algorithm="none"),
        {"Authorization": f"Bearer {SERVER_TOKEN}"},
    ],
    ids=["nothing", "the page", "the phone", "forged", "another app", "another issuer", "expired", "shared secret", "unsigned", "a Home Assistant token"],
)
def test_anyone_else_is_told_where_to_sign_in(ha, authentik, public, headers):
    reply = ask(public, "tools/call", {"name": "get_home", "arguments": {}}, headers=headers)

    assert reply.status_code == 401
    assert reply.headers["www-authenticate"] == f'Bearer resource_metadata="https://public.test{METADATA}"'
    assert ha.calls == []


def test_where_to_sign_in_is_public(public):
    reply = public.get(METADATA)

    assert reply.status_code == 200
    assert reply.json()["resource"] == "https://public.test/mcp"
    assert reply.json()["authorization_servers"] == [ISSUER]


def test_no_claude_is_accepted_until_it_is_configured(ha, authentik, public, monkeypatch):
    monkeypatch.delenv("MCP_OIDC_CLIENT_ID")

    assert ask(public, "tools/list").status_code == 401


# Intent: Claude keeps its sign-in when the house cannot check it.
def test_an_unreachable_authentik_is_not_a_refusal(ha, authentik, public):
    authentik.down = True

    assert ask(public, "tools/list").status_code == 503


# Intent: the person can let Claude read freely and approve each change, and no
# tool moves a lock.
def test_the_tools_say_which_of_them_change_the_house(authentik, public):
    tools = {tool["name"]: tool for tool in ask(public, "tools/list").json()["result"]["tools"]}

    assert [name for name, tool in tools.items() if tool["annotations"]["readOnlyHint"]] == ["get_home", "search_music", "get_queue"]
    assert set(tools) == {
        "get_home", "set_lights", "set_automatic_lighting", "set_adaptive_lighting",
        "control_music", "search_music", "play_music", "get_queue", "change_queue", "clear_queue", "set_thermostat", "control_vacuum",
    }  # fmt: skip


def test_reading_the_house_takes_one_read_and_leaves_the_key_out(ha, authentik, public):
    art = {"state": "playing", "attributes": {"entity_picture": "/api/media_player_proxy/x?token=a-key"}}
    ha.changed = {"media_player.office": art}

    result = use(public, "get_home")

    assert [path for _, path, _, _ in ha.calls] == ["/api/states"]
    home = json.loads(result["content"][0]["text"])
    assert home["lights"]["office"]["brightness_percent"] == 47
    assert home["speakers"]["office"]["status"] == "playing"
    assert home["doors"]["back_door"] == {"state": "open", "lock_status": "unlocked"}
    assert "a-key" not in str(result)


@pytest.mark.parametrize(
    "tool, arguments, expected",
    [
        ("set_lights", {"lights": ["office"], "on": False}, [("light/turn_off", {"entity_id": "light.office"})]),
        ("set_lights", {"lights": ["office", "kitchen"], "on": True}, [("light/turn_on", {"entity_id": "light.office"}), ("light/turn_on", {"entity_id": "light.kitchen"})]),
        ("set_lights", {"lights": ["office"], "brightness_percent": 40, "color_temp_kelvin": 2700}, [("light/turn_on", {"entity_id": "light.office", "brightness": 102}), ("light/turn_on", {"entity_id": "light.office", "color_temp_kelvin": 2700})]),
        ("set_automatic_lighting", {"lights": ["kitchen", "dining_room"], "on": False}, [("automation/turn_off", {"entity_id": "automation.kitchen_dining_automated_lights"})]),
        ("set_adaptive_lighting", {"sleep_mode": True}, [("switch/turn_on", {"entity_id": "switch.adaptive_lighting_sleep_mode_adaptive_lighting"})]),
        ("set_adaptive_lighting", {"on": False}, [("switch/turn_off", {"entity_id": "switch.adaptive_lighting_adaptive_lighting"})]),
        ("control_music", {"speakers": ["office"], "action": "play", "volume_percent": 20}, [("media_player/volume_set", {"entity_id": "media_player.office", "volume_level": 0.2}), ("media_player/media_play", {"entity_id": "media_player.office"})]),
        ("control_music", {"speakers": ["office"], "muted": False}, [("media_player/volume_mute", {"entity_id": "media_player.office", "is_volume_muted": False})]),
        ("control_music", {"speakers": ["office"], "shuffle": True}, [("media_player/shuffle_set", {"entity_id": "media_player.office", "shuffle": True})]),
        ("control_vacuum", {"action": "return_to_dock"}, [("vacuum/return_to_base", {"entity_id": "vacuum.x40_ultra"})]),
    ],
)  # fmt: skip
def test_each_tool_sends_what_was_asked(ha, authentik, public, tool, arguments, expected):
    result = use(public, tool, **arguments)

    assert not result.get("isError"), result
    assert sent(ha) == expected
    assert {token for _, _, token, _ in ha.calls} == {SERVER_TOKEN}


THERMOSTAT = "climate.nest_learning_thermostat_4th_gen_thermostat"


@pytest.mark.parametrize(
    "mode, arguments, expected",
    [
        ("heat", {"temperature": 68}, {"temperature": 68}),
        ("heat_cool", {"low": 66, "high": 74}, {"target_temp_low": 66, "target_temp_high": 74}),
        ("heat_cool", {"temperature": 68}, None),
        ("heat_cool", {"low": 74, "high": 66}, None),
        ("heat", {"low": 66, "high": 74}, None),
        ("off", {"temperature": 68}, None),
    ],
)
def test_the_thermostat_takes_what_its_mode_holds(ha, authentik, public, mode, arguments, expected):
    ha.changed = {THERMOSTAT: {"state": mode, "attributes": {}}}

    result = use(public, "set_thermostat", **arguments)

    assert result["isError"] is (expected is None)
    assert sent(ha) == ([] if expected is None else [("climate/set_temperature", {"entity_id": THERMOSTAT, **expected})])


@pytest.fixture
def rooms(ha):
    api.mcp_server.get_room_data.cache_clear()
    named = [{"name": "Kitchen", "id": 6}, {"name": "Office", "id": 7}]
    ha.changed = {"vacuum.x40_ultra": {"state": "docked", "attributes": {"rooms": {"Map 1": named}}}}
    yield
    api.mcp_server.get_room_data.cache_clear()


def test_the_vacuum_cleans_the_rooms_named(ha, authentik, public, rooms):
    assert "no room called Attic" in use(public, "control_vacuum", action="clean_rooms", rooms=["Attic"])["content"][0]["text"]
    assert sent(ha) == []

    use(public, "control_vacuum", action="clean_rooms", rooms=["Office"])
    assert sent(ha) == [("dreame_vacuum/vacuum_clean_segment", {"entity_id": "vacuum.x40_ultra", "segments": [7]})]


# Intent: a vague or mistaken request changes nothing, rather than every room.
@pytest.mark.parametrize(
    "tool, arguments",
    [
        ("set_lights", {"lights": [], "on": False}),
        ("set_lights", {"on": False}),
        ("set_lights", {"lights": ["attic"], "on": True}),
        ("set_lights", {"lights": ["office"]}),
        ("set_lights", {"lights": ["office"], "on": False, "brightness_percent": 50}),
        ("set_lights", {"lights": ["office"], "brightness_percent": 0}),
        ("control_music", {"speakers": ["office"], "volume_percent": 150}),
        ("control_music", {"speakers": ["office"]}),
        ("play_music", {"speaker": "office", "uri": "http://elsewhere.test/a.mp3", "when": "now"}),
        ("play_music", {"speaker": "attic", "uri": "spotify:track:" + "a" * 22, "when": "now"}),
        ("play_music", {"speaker": "office", "uri": "spotify:track:" + "a" * 22}),
        ("search_music", {"query": ""}),
        ("change_queue", {"speaker": "office", "action": "clear", "index": 0, "uri": "x"}),
        ("set_adaptive_lighting", {}),
        ("control_vacuum", {"action": "clean_rooms"}),
        ("control_vacuum", {"action": "start", "rooms": ["Kitchen"]}),
        ("unlock_door", {"door": "back_door"}),
    ],
)
def test_an_unclear_request_changes_nothing(ha, authentik, public, tool, arguments):
    reply = ask(public, "tools/call", {"name": tool, "arguments": arguments}).json()

    assert "error" in reply or reply["result"]["isError"]
    assert ha.calls == []


# Intent: Claude can say why nothing happened.
def test_a_silent_home_assistant_is_named(ha, authentik, public):
    ha.down = True

    for tool, arguments in [("get_home", {}), ("set_lights", {"lights": ["office"], "on": True})]:
        result = use(public, tool, **arguments)
        assert result["isError"] and "Home Assistant is not answering" in result["content"][0]["text"]


TRACK = "spotify:track:" + "a" * 22


def test_searching_gives_what_play_music_takes(ha, authentik, public, monkeypatch):
    pick = {"uri": TRACK, "title": "Movement", "by": "Hozier"}
    found = {"tracks": [{**pick, "picture": "https://i.scdn.co/x"}], "albums": [], "playlists": []}
    monkeypatch.setattr(api.spotify, "search", lambda query: found)

    result = use(public, "search_music", query="movement")

    assert json.loads(result["content"][0]["text"]) == {"tracks": [pick], "albums": [], "playlists": []}
    assert ha.calls == []


def test_a_search_that_fails_says_why(ha, authentik, public, monkeypatch):
    monkeypatch.delenv("SPOTIFY_CLIENT_ID", raising=False)

    result = use(public, "search_music", query="movement")

    assert result["isError"] and "Spotify isn't set up" in result["content"][0]["text"]


@pytest.mark.parametrize("when, enqueue", [("now", "replace"), ("next", "next"), ("last", "add")])
def test_music_plays_when_it_was_asked_to(ha, authentik, public, when, enqueue):
    ha.changed = on_song(1)

    assert not use(public, "play_music", speaker="office", uri=TRACK, when=when).get("isError")
    body = {"entity_id": "media_player.office", "media_content_type": "music", "media_content_id": TRACK, "enqueue": enqueue}
    assert sent(ha) == [("media_player/play_media", body)]


# Intent: Claude never says a song is queued where nobody would hear it.
@pytest.mark.parametrize("changed", [{}, on_song(1, source="Spotify Connect")])
def test_music_joins_no_queue_that_is_not_playing(ha, authentik, public, changed):
    ha.changed = changed

    result = use(public, "play_music", speaker="office", uri=TRACK, when="next")

    assert result["isError"] and "Use now" in result["content"][0]["text"]
    assert sent(ha) == []


def test_the_queue_can_be_read(ha, authentik, public):
    ha.changed = on_song(1)
    ha.queue = queued("a", "b")

    queue = json.loads(use(public, "get_queue", speaker="office")["content"][0]["text"])

    assert queue == {"total": 1, "songs": [{"index": 1, "uri": "x-sonos-spotify:b", "title": "b", "by": "by b"}]}


# Intent: skipping works by any speaker in the group, though only its leader takes it.
@pytest.mark.parametrize(
    "action, service, entity",
    [("skip_to", "sonos/play_queue", "media_player.kitchen"), ("remove", "sonos/remove_from_queue", "media_player.office")],
)
def test_the_queue_can_be_changed(ha, authentik, public, action, service, entity):
    ha.changed = on_song(1, group_members=["media_player.kitchen", "media_player.office"])
    ha.queue = queued("a", "b")

    assert not use(public, "change_queue", speaker="office", action=action, index=1, uri="x-sonos-spotify:b").get("isError")
    assert sent(ha)[-1] == (service, {"entity_id": entity, "queue_position": 1})


def test_the_queue_can_be_cleared(ha, authentik, public):
    ha.changed = on_song(1)
    ha.queue = queued("a", "b", "c")

    result = use(public, "clear_queue", speaker="office")

    assert result["content"][0]["text"] == "Removed 2 songs."
    assert [body["queue_position"] for path, body in sent(ha) if path == "sonos/remove_from_queue"] == [2, 1]


def test_a_queue_that_moved_on_is_left_alone(ha, authentik, public):
    ha.queue = queued("a", "b")

    result = use(public, "change_queue", speaker="office", action="remove", index=0, uri="x-sonos-spotify:b")

    assert result["isError"] and "The queue has changed" in result["content"][0]["text"]
    assert [path for path, _ in sent(ha)] == ["sonos/get_queue"]
