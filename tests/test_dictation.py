"""Asking for music out loud, with the dictation service stood in at the HTTP boundary."""

import io
import wave

import pytest
from requests import ConnectionError, Response

import dictation
from tests.test_api import api, ha, http, settings, sign_in  # noqa: F401
from tests.test_music_ask import claude, says  # noqa: F401


def recording(seconds=1.0, rate=16000, channels=1, width=2, sample=b"\x01"):
    file = io.BytesIO()
    with wave.open(file, "wb") as out:
        out.setnchannels(channels)
        out.setsampwidth(width)
        out.setframerate(rate)
        out.writeframes(sample * int(seconds * rate) * channels * width)
    return file.getvalue()


class Dictation:
    def __init__(self):
        self.calls = []
        self.status = 200
        self.body = b'{"text": " skip this "}'
        self.down = False

    def __call__(self, url, **kwargs):
        self.calls.append((url, kwargs))
        if self.down:
            raise ConnectionError("refused")
        response = Response()
        response.status_code, response._content = self.status, self.body
        return response


@pytest.fixture
def ears(monkeypatch):
    stand_in = Dictation()
    monkeypatch.setenv("DICTATION_URL", "https://dictation.test")
    monkeypatch.setenv("DICTATION_KEY", "shared")
    monkeypatch.setattr(dictation.session, "post", stand_in)
    return stand_in


def speak(sound, speaker="office"):
    return http.post("/music/ask", params={"speaker": speaker}, content=sound, headers={**sign_in(), "Content-Type": "audio/wav"})


def test_what_is_heard_is_asked_and_shown(ha, claude, ears):
    claude.replies = [says("Skipped it.")]

    reply = speak(recording())

    assert reply.json() == {"heard": "skip this", "said": "Skipped it.", "changed": False}
    assert "They said: skip this" in str(claude.asked[0]["messages"])
    url, sent = ears.calls[0]
    assert url == "https://dictation.test/v1/audio/transcriptions"
    assert sent["headers"] == {"Authorization": "Bearer shared"}


# Intent: without quiet around it, a short word is misheard or lost.
def test_quiet_is_put_around_the_recording(ha, claude, ears):
    claude.replies = [says("Skipped it.")]

    speak(recording(seconds=1))

    with wave.open(io.BytesIO(ears.calls[0][1]["files"]["file"][1])) as sent:
        sound = sent.readframes(sent.getnframes())
    assert sound == bytes(16000) + b"\x01" * 32000 + bytes(16000)


def test_hearing_nothing_asks_for_nothing(ha, claude, ears):
    ears.body = b'{"text": ""}'

    reply = speak(recording())

    assert (reply.json()["heard"], reply.json()["changed"]) == ("", False)
    assert claude.asked == []


# Intent: when only voice is broken, people are told that typing still works.
@pytest.mark.parametrize("fault", [{"down": True}, {"status": 401}, {"status": 500}, {"body": b"oops"}, {"body": b"{}"}])
def test_a_broken_dictation_is_named(ha, claude, ears, fault):
    vars(ears).update(fault)

    reply = speak(recording())

    assert (reply.status_code, reply.json()["detail"]) == (502, "Voice isn't working right now, but typing still does")
    assert claude.asked == []


def test_without_a_key_it_says_so(ha, claude, ears, monkeypatch):
    monkeypatch.delenv("DICTATION_KEY")

    assert speak(recording()).status_code == 503


@pytest.mark.parametrize(
    "sound, status",
    [
        (b"", 422),
        (b"not a recording", 422),
        (b"RIFF", 422),
        (recording(channels=2), 422),
        (recording(width=1), 422),
        (recording(seconds=dictation.MOST_SECONDS + 1), 422),
        (bytes(dictation.MOST_BYTES + 1), 413),
    ],
)
def test_what_cannot_be_heard_goes_nowhere(ha, claude, ears, sound, status):
    assert speak(sound).status_code == status
    assert ears.calls == [] and claude.asked == []


def test_the_longest_recording_fits(ha, claude, ears):
    claude.replies = [says("Done.")]

    assert speak(recording(seconds=dictation.MOST_SECONDS)).status_code == 200


def test_an_unknown_speaker_is_refused_unheard(ha, claude, ears):
    assert speak(recording(), "garage").status_code == 404
    assert ears.calls == []


def test_a_recording_needs_a_sign_in(ha, claude, ears):
    assert http.post("/music/ask", params={"speaker": "office"}, content=recording()).status_code == 401
    assert ears.calls == []
