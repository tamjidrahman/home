"""Searching Spotify, with Spotify stood in at the HTTP boundary."""

import pytest
from httmock import HTTMock, all_requests, response
from requests.exceptions import ConnectionError

import spotify
from tests.test_api import http, sign_in

TRACK = {
    "uri": "spotify:track:1",
    "name": "Would That I",
    "artists": [{"name": "Hozier"}, {"name": "Another"}],
    "album": {"images": [{"url": "big", "width": 640}, {"url": "middle", "width": 300}, {"url": "small", "width": 64}]},
}
ALBUM = {"uri": "spotify:album:1", "name": "Wasteland, Baby!", "artists": [{"name": "Hozier"}], "images": []}
PLAYLIST = {"uri": "spotify:playlist:1", "name": "Mix", "owner": {"display_name": None}, "images": [{"url": "own", "width": None}]}


class Spotify:
    def __init__(self):
        self.tokens = 0
        self.searches = []
        self.expired = set()
        self.status = 200
        self.token_status = 200
        self.down = False

    def __call__(self):
        @all_requests
        def handle(url, request):
            if self.down:
                raise ConnectionError("refused")
            if url.netloc == "accounts.spotify.com":
                self.tokens += 1
                return response(self.token_status, {"access_token": f"token-{self.tokens}", "expires_in": 3600}, request=request)
            token = request.headers["Authorization"].removeprefix("Bearer ")
            self.searches.append((token, url.query))
            if token in self.expired:
                return response(401, {}, request=request)
            found = {"tracks": {"items": [TRACK]}, "albums": {"items": [ALBUM]}, "playlists": {"items": [None, PLAYLIST]}}
            return response(self.status, found, request=request)

        return HTTMock(handle)


@pytest.fixture
def catalogue(monkeypatch):
    monkeypatch.setenv("AUTHENTIK_CLIENT_ID", "home-client-id")
    monkeypatch.setenv("AUTHENTIK_CLIENT_SECRET", "home-client-secret-" + "x" * 48)
    monkeypatch.setenv("SPOTIFY_CLIENT_ID", "id")
    monkeypatch.setenv("SPOTIFY_CLIENT_SECRET", "secret")
    monkeypatch.setattr(spotify, "_token", None)
    stand_in = Spotify()
    with stand_in():
        yield stand_in


def search(query="hozier & co"):
    return http.get("/music/search", params={"query": query}, headers=sign_in())


def test_a_search_gives_what_a_row_needs(catalogue):
    reply = search()

    assert reply.status_code == 200
    assert reply.json() == {
        "tracks": [{"uri": "spotify:track:1", "title": "Would That I", "by": "Hozier, Another", "picture": "middle"}],
        "albums": [{"uri": "spotify:album:1", "title": "Wasteland, Baby!", "by": "Hozier", "picture": None}],
        "playlists": [{"uri": "spotify:playlist:1", "title": "Mix", "by": "", "picture": "own"}],
    }
    assert "q=hozier+%26+co" in catalogue.searches[0][1]


def test_the_token_is_kept_and_replaced_once_refused(catalogue):
    search()
    search()
    assert catalogue.tokens == 1

    catalogue.expired.add("token-1")
    assert search().status_code == 200
    assert catalogue.tokens == 2


def test_a_search_needs_words(catalogue):
    assert search("").status_code == 422
    assert catalogue.searches == []


@pytest.mark.parametrize(
    "broken, detail",
    [
        ({"down": True}, "Spotify is not answering"),
        ({"status": 429}, "Spotify is getting too many searches. Try again later"),
        ({"status": 500}, "Spotify answered 500"),
        ({"token_status": 400}, "Spotify refused the server's sign-in"),
    ],
)
def test_a_failed_search_says_why(catalogue, broken, detail):
    for name, value in broken.items():
        setattr(catalogue, name, value)

    reply = search()

    assert reply.status_code == 502
    assert reply.json() == {"detail": detail}


@pytest.mark.parametrize("name", ["SPOTIFY_CLIENT_ID", "SPOTIFY_CLIENT_SECRET"])
def test_a_server_without_spotify_says_so(catalogue, monkeypatch, name):
    monkeypatch.delenv(name)

    reply = search()

    assert reply.status_code == 503
    assert reply.json() == {"detail": "Spotify isn't set up on the server"}
    assert catalogue.tokens == 0
