"""Turning a recording into words, at the house's own dictation service."""

import io
import os
import wave

from requests import RequestException, Session

MODEL = "phonon-2"
# The app stops at 15 seconds. This leaves room for a slow stop.
MOST_SECONDS = 20
# 20 seconds at the rate the app records, and some to spare.
MOST_BYTES = 1_000_000
# It takes well under a second. Longer means that it is stuck.
TIMEOUT = 8
# Without quiet at either end, the model lost whole recordings and heard "pause" as "cause".
QUIET_SECONDS = 0.5

session = Session()


class DictationError(Exception):
    """The dictation service did not give a usable answer."""


class NotSetUpError(DictationError):
    """The server has no dictation service to ask."""


class NotARecordingError(DictationError):
    """What was sent can't be listened to."""


def _with_quiet(recording: bytes) -> bytes:
    """The recording with quiet at both ends, and nothing else its file carried."""
    try:
        with wave.open(io.BytesIO(recording)) as heard:
            channels, width, rate = heard.getnchannels(), heard.getsampwidth(), heard.getframerate()
            if channels != 1 or width != 2 or not 8000 <= rate <= 48000:
                raise NotARecordingError("That recording isn't in a form the server can hear")
            sound = heard.readframes(MOST_SECONDS * rate + 1)
    except (wave.Error, EOFError) as error:
        raise NotARecordingError("That isn't a recording") from error
    if len(sound) > MOST_SECONDS * rate * width:
        raise NotARecordingError("That recording is too long")
    quiet = bytes(int(QUIET_SECONDS * rate) * width)
    file = io.BytesIO()
    with wave.open(file, "wb") as padded:
        padded.setnchannels(1)
        padded.setsampwidth(width)
        padded.setframerate(rate)
        padded.writeframes(quiet + sound + quiet)
    return file.getvalue()


def hear(recording: bytes) -> str:
    """The words in a WAV recording, or nothing when there were none. It is kept nowhere."""
    url = os.getenv("DICTATION_URL")
    key = os.getenv("DICTATION_KEY")
    if not (url and key):
        raise NotSetUpError("Voice isn't set up on the server")
    sound = _with_quiet(recording)
    try:
        response = session.post(
            f"{url}/v1/audio/transcriptions",
            headers={"Authorization": f"Bearer {key}"},
            files={"file": ("recording.wav", sound, "audio/wav")},
            data={"model": MODEL},
            timeout=TIMEOUT,
        )
    except RequestException as error:
        raise DictationError("Voice isn't working right now, but typing still does") from error
    if not response.ok:
        print(f"warning: dictation answered {response.status_code} ({response.text[:200]})")
        raise DictationError("Voice isn't working right now, but typing still does")
    try:
        return response.json()["text"].strip()
    except (ValueError, KeyError, TypeError, AttributeError) as error:
        raise DictationError("Voice isn't working right now, but typing still does") from error
