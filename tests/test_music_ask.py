"""Asking for music in words, with Claude stood in at the HTTP boundary."""

import json

import anthropic
import httpx2
import pytest

import music_ask
from tests.test_api import api, ha, http, on_song, queued, settings, sign_in  # noqa: F401

MUSIC = {"control_music", "search_music", "play_music", "get_queue", "change_queue", "clear_queue"}


def says(text, stop_reason="end_turn"):
    return stop_reason, [{"type": "text", "text": text}]


def uses(*calls):
    return "tool_use", [{"type": "tool_use", "id": f"call-{n}", "name": name, "input": arguments} for n, (name, arguments) in enumerate(calls)]


class Claude:
    def __init__(self):
        self.replies = []
        self.asked = []
        self.status = 200
        self.down = False

    def __call__(self, request):
        if self.down:
            raise httpx2.ConnectError("refused")
        self.asked.append(json.loads(request.content))
        if self.status != 200:
            return httpx2.Response(self.status, json={"type": "error", "error": {"type": "error", "message": "no"}})
        # The last is said again and again.
        stop_reason, content = self.replies.pop(0) if len(self.replies) > 1 else self.replies[0]
        usage = {"input_tokens": 1, "output_tokens": 1}
        return httpx2.Response(200, json={"id": "m", "type": "message", "role": "assistant", "model": "m", "content": content, "stop_reason": stop_reason, "stop_sequence": None, "usage": usage})


@pytest.fixture
def claude(monkeypatch):
    stand_in = Claude()
    transport = httpx2.MockTransport(stand_in)
    monkeypatch.setattr(
        music_ask,
        "_client",
        lambda: anthropic.AsyncAnthropic(api_key="key", max_retries=0, http_client=httpx2.AsyncClient(transport=transport)),
    )
    return stand_in


def ask(words="skip this", speaker="office"):
    return http.post("/music/ask", params={"words": words, "speaker": speaker}, headers=sign_in())


def sent(ha):
    return [(path.removeprefix("/api/services/"), body) for method, path, _, body in ha.calls if method == "POST"]


def test_what_was_said_is_done(ha, claude):
    claude.replies = [uses(("control_music", {"speakers": ["office"], "action": "next"})), says("Skipped it.")]

    reply = ask()

    assert reply.json() == {"said": "Skipped it.", "changed": True}
    assert sent(ha) == [("media_player/media_next_track", {"entity_id": "media_player.office"})]
    assert claude.asked[1]["messages"][-1]["content"][0]["is_error"] is False


# Intent: talking to the music opens nothing else in the house, whatever a title or a person says.
def test_only_the_music_can_be_reached(ha, claude):
    claude.replies = [uses(("set_lights", {"lights": ["office"], "on": False})), says("I can only control music.")]

    reply = ask("turn off the office light")

    assert {tool["name"] for tool in claude.asked[0]["tools"]} == MUSIC
    assert reply.json() == {"said": "I can only control music.", "changed": False}
    assert sent(ha) == []


def test_a_tool_that_fails_is_told_to_claude_and_changes_nothing(ha, claude):
    claude.replies = [uses(("play_music", {"speaker": "office", "uri": "http://elsewhere.test/a.mp3", "when": "now"})), says("I couldn't.")]

    assert ask().json()["changed"] is False
    assert claude.asked[1]["messages"][-1]["content"][0]["is_error"] is True
    assert sent(ha) == []


def test_reading_the_queue_changes_nothing(ha, claude):
    ha.changed = on_song(1)
    ha.queue = queued("a", "b")
    claude.replies = [uses(("get_queue", {"speaker": "office"})), says("b is next.")]

    assert ask("what's next").json() == {"said": "b is next.", "changed": False}
    assert "x-sonos-spotify:b" in claude.asked[1]["messages"][-1]["content"][0]["content"]


# Intent: the picture's address carries a key to Home Assistant.
def test_claude_hears_what_is_playing_and_no_key(ha, claude):
    ha.changed = {"media_player.office": {"state": "playing", "attributes": {"media_title": "Yellow", "entity_picture": "/api/x?token=a-key"}}}
    claude.replies = [says("Yellow.")]

    ask("what is this")

    said = json.dumps(claude.asked)
    assert "Yellow" in said and "what is this" in said and "a-key" not in said


# Intent: nobody is told that nothing happened when something did.
@pytest.mark.parametrize("last", [says("Skipp", "max_tokens"), says("", "refusal"), says("")])
def test_an_unfinished_answer_owns_up_to_what_was_done(ha, claude, last):
    claude.replies = [uses(("control_music", {"speakers": ["office"], "action": "next"})), last]

    reply = ask()

    assert reply.status_code == 502
    assert reply.json()["detail"] == "Claude didn't finish, and only part of it may be done"


def test_claude_cannot_go_on_forever(ha, claude):
    claude.replies = [uses(("get_queue", {"speaker": "office"}))]

    assert ask().status_code == 502
    assert len(claude.asked) == music_ask.MOST_REPLIES


@pytest.mark.parametrize("status, detail", [(400, "Claude answered 400"), (401, "Claude refused the server's key"), (429, "Claude is getting too many requests"), (529, "Claude answered 529")])
def test_a_refusal_is_named(ha, claude, status, detail):
    claude.status = status

    reply = ask()

    assert (reply.status_code, reply.json()["detail"]) == (502, detail)


def test_a_silent_claude_is_named(ha, claude):
    claude.down = True

    assert ask().json()["detail"] == "Claude is not answering"


def test_one_that_takes_too_long_is_given_up(ha, claude, monkeypatch):
    monkeypatch.setattr(music_ask, "SECONDS", 0)
    claude.replies = [says("Late.")]

    assert ask().json()["detail"] == "That took too long"


def test_asking_needs_a_key(ha, monkeypatch):
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)

    reply = ask()

    assert (reply.status_code, reply.json()["detail"]) == (503, "Asking isn't set up on the server")


@pytest.mark.parametrize("words, speaker, status", [("", "office", 422), ("x" * 501, "office", 422), ("skip", "attic", 404)])
def test_nothing_is_asked_without_words_or_a_speaker(ha, claude, words, speaker, status):
    assert ask(words, speaker).status_code == status
    assert claude.asked == [] and ha.calls == []
