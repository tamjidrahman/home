"""Searching Spotify's catalogue. Sonos does the playing, with the account linked in its own app."""

import os
import threading
import time

from requests import RequestException, Session

TOKEN_URL = "https://accounts.spotify.com/api/token"
SEARCH_URL = "https://api.spotify.com/v1/search"
# The most Spotify gives for each kind.
LIMIT = 10
# Without a country, Spotify calls everything unavailable.
MARKET = "US"
# Wide enough for a row's picture on a sharp screen.
PICTURE_WIDTH = 150

session = Session()


class SpotifyError(Exception):
    """Spotify did not give a usable answer."""


class NotSetUpError(SpotifyError):
    """The server has no Spotify app to search with."""


_token: str | None = None
_expires = 0.0
_lock = threading.Lock()


def _access_token(refused: str | None = None) -> str:
    """The app's own token, which can search and sees nobody's account."""
    global _token, _expires
    client_id = os.getenv("SPOTIFY_CLIENT_ID")
    client_secret = os.getenv("SPOTIFY_CLIENT_SECRET")
    if not (client_id and client_secret):
        raise NotSetUpError("Spotify isn't set up on the server")
    with _lock:
        if _token is None or _token == refused or time.monotonic() >= _expires:
            response = _send(
                "POST", TOKEN_URL, data={"grant_type": "client_credentials"}, auth=(client_id, client_secret)
            )
            if not response.ok:
                raise SpotifyError("Spotify refused the server's sign-in")
            answer = response.json()
            _token = answer["access_token"]
            _expires = time.monotonic() + answer["expires_in"] - 60
        return _token


def _send(method: str, url: str, **kwargs):
    try:
        return session.request(method, url, timeout=5, **kwargs)
    except RequestException as error:
        raise SpotifyError("Spotify is not answering") from error


def _picture(images: list[dict] | None) -> str | None:
    """The smallest that is still sharp. A playlist's own picture may not say its width."""
    if not images:
        return None
    wide_enough = [image for image in images if (image.get("width") or 0) >= PICTURE_WIDTH]
    return min(wide_enough, key=lambda image: image["width"], default=images[0])["url"]


def _artists(item: dict) -> str:
    return ", ".join(artist["name"] for artist in item["artists"])


def search(query: str) -> dict[str, list[dict]]:
    """Songs, albums and playlists, each with the uri a speaker plays it by."""
    params = {"q": query, "type": "track,album,playlist", "limit": LIMIT, "market": MARKET}
    token = _access_token()
    response = _send("GET", SEARCH_URL, params=params, headers={"Authorization": f"Bearer {token}"})
    if response.status_code == 401:
        token = _access_token(refused=token)
        response = _send("GET", SEARCH_URL, params=params, headers={"Authorization": f"Bearer {token}"})
    if response.status_code == 429:
        raise SpotifyError("Spotify is getting too many searches. Try again later")
    if not response.ok:
        raise SpotifyError(f"Spotify answered {response.status_code}")
    found = response.json()

    def items(kind: str) -> list[dict]:
        # Spotify leaves a null where a playlist can't be shown.
        return [item for item in (found.get(kind) or {}).get("items", []) if item]

    return {
        "tracks": [
            {"uri": t["uri"], "title": t["name"], "by": _artists(t), "picture": _picture(t["album"].get("images"))}
            for t in items("tracks")
        ],
        "albums": [
            {"uri": a["uri"], "title": a["name"], "by": _artists(a), "picture": _picture(a.get("images"))}
            for a in items("albums")
        ],
        "playlists": [
            {
                "uri": p["uri"],
                "title": p["name"],
                "by": (p.get("owner") or {}).get("display_name") or "",
                "picture": _picture(p.get("images")),
            }
            for p in items("playlists")
        ],
    }
