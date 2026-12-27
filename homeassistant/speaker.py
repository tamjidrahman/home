import re
from typing import Callable, Iterable
from homeassistant import client
from homeassistant.commandable import Commandable, CommandableGroup


# A song, album or playlist, as Spotify names it.
SPOTIFY_URI = re.compile(r"spotify:(track|album|playlist):[A-Za-z0-9]{22}")


class NotPlayableError(ValueError):
    """This names no Spotify song, album or playlist, or no way to play it."""


class QueueChangedError(Exception):
    """The song is no longer where the caller saw it."""


def queue_position(raw_status: dict) -> int | None:
    """Which song of the queue is on, from 1, or None when the music comes from elsewhere."""
    attributes = raw_status["attributes"]
    # Home Assistant names a source only for what bypasses the queue: Spotify's own app, AirPlay, the TV.
    return None if attributes.get("source") else attributes.get("queue_position")


class Speaker(Commandable):
    def __init__(self, entity_id):
        self._entity_id = entity_id

    @property
    def entity_id(self):
        return self._entity_id

    @property
    def name(self):
        # override readable name to exclude "media_player." prefix
        return self._entity_id[len("media_player.") :]

    def status(self, verbose: bool = False):
        """Get status of the speaker."""
        raw_status = client.get_entity_status(self.entity_id)

        if verbose:
            return raw_status

        return self._reading(raw_status)

    def _reading(self, raw_status: dict) -> dict:
        # An unavailable speaker reports no volume at all.
        level = raw_status["attributes"].get("volume_level")

        return {
            "status": raw_status["state"],
            "is_muted": raw_status["attributes"].get("is_volume_muted"),
            "volume": None if level is None else round(level * 100),
            "media_title": raw_status["attributes"].get("media_title"),
            "media_artist": raw_status["attributes"].get("media_artist"),
            "media_album_name": raw_status["attributes"].get("media_album_name"),
            "media_playlist": raw_status["attributes"].get("media_playlist"),
        }

    def __run(self, command: str):
        """Execute a media player command on the speaker."""
        client.command_service(
            "media_player",
            command,
            {"entity_id": self.entity_id},
        )

    def play(self):
        """Play media on the speaker."""
        self.__run("media_play")

    def play_spotify(self, uri: str, enqueue: str = "replace"):
        """Play or queue a Spotify song, album or playlist.

        Args:
            uri: As in spotify:album:4aawyAB9vmqN3uQ7FjRGTy.
            enqueue: "replace" plays it in place of the queue, "next" puts it after this song, "add" at the end.
        """
        # Home Assistant would fetch and play any address it is given.
        if not SPOTIFY_URI.fullmatch(uri):
            raise NotPlayableError("Not a Spotify song, album or playlist")
        if enqueue not in ("replace", "next", "add"):
            raise NotPlayableError("A song can replace the queue, go next or be added")
        # Sonos plays it with the Spotify account linked in the Sonos app.
        return client.command_service(
            "media_player",
            "play_media",
            {
                "entity_id": self.entity_id,
                "media_content_type": "music",
                "media_content_id": uri,
                "enqueue": enqueue,
            },
        )

    def _queue(self) -> list[dict]:
        """Every song in the queue, played ones too. The queue is Sonos's own, so only its integration has it."""
        return client.ask_service("sonos", "get_queue", {"entity_id": self.entity_id})[self.entity_id]

    def _upcoming(self, limit: int) -> dict:
        """What plays after this song."""
        position = queue_position(client.get_entity_status(self.entity_id))
        if position is None:
            return {"total": 0, "songs": []}
        # The position counts from 1 and the queue from 0, so it is the next song's place.
        songs = self._queue()[position:]
        return {
            "total": len(songs),
            "songs": [
                {
                    "index": index,
                    "uri": song["media_content_id"],
                    "title": song["media_title"] or "Untitled",
                    "by": song["media_artist"] or "",
                }
                for index, song in enumerate(songs[:limit], start=position)
            ],
        }

    def __at(self, service: str, index: int, uri: str):
        # A queue moves on by itself and others change it, so a place alone could be another song by now.
        queue = self._queue()
        if not (0 <= index < len(queue) and queue[index]["media_content_id"] == uri):
            raise QueueChangedError("The queue has changed since")
        return client.command_service("sonos", service, {"entity_id": self.entity_id, "queue_position": index})

    def queue_play(self, index: int, uri: str):
        """Jump to a song in the queue."""
        return self.__at("play_queue", index, uri)

    def queue_remove(self, index: int, uri: str):
        """Take a song out of the queue."""
        return self.__at("remove_from_queue", index, uri)

    def queue_clear(self) -> int:
        """Take out every song after this one, which plays on. Gives how many went."""
        # Home Assistant's own clear_playlist would stop this song too.
        position = queue_position(client.get_entity_status(self.entity_id))
        if position is None:
            return 0
        removed = 0
        # From the end, so the places of those still to go don't move.
        for index in reversed(range(position, len(self._queue()))):
            # A long queue takes a while, and a song that has come on since is left to play.
            now = queue_position(client.get_entity_status(self.entity_id))
            if now is None or now > index:
                break
            client.command_service("sonos", "remove_from_queue", {"entity_id": self.entity_id, "queue_position": index})
            removed += 1
        return removed

    def shuffle_set(self, shuffle: bool):
        """Play the queue in a random order, or in its own."""
        return client.command_service(
            "media_player", "shuffle_set", {"entity_id": self.entity_id, "shuffle": shuffle}
        )

    def pause(self):
        """Pause media on the speaker."""
        self.__run("media_pause")

    def next(self):
        """Play next track on the speaker."""
        self.__run("media_next_track")

    def previous(self):
        """Play next track on the speaker."""
        self.__run("media_previous_track")

    def stop(self):
        """Play next track on the speaker."""
        self.__run("media_stop")

    def volume_up(self):
        """Raise volume of the speaker."""
        self.__run("volume_up")

    def volume_down(self):
        """Lower volume of the speaker."""
        self.__run("volume_down")

    def volume_set(self, volume: int):
        """Set volume of the speaker."""
        return client.command_service(
            "media_player",
            "volume_set",
            {
                "entity_id": self.entity_id,
                "volume_level": volume / 100,
            },
        )

    def volume_mute(self, mute: bool = True):
        """Mute or unmute the speaker.

        Args:
            mute: True to mute, False to unmute. Defaults to True.
        """
        return client.command_service(
            "media_player",
            "volume_mute",
            {
                "entity_id": self.entity_id,
                "is_volume_muted": mute,
            },
        )

    def volume_unmute(self):
        return self.volume_mute(mute=False)


class SpeakerGroup(CommandableGroup):
    def join_speakers(self):
        """Join speakers"""
        return client.command_service(
            "script",
            "turn_on",
            {"entity_id": "script.join_speakers"},
        )

    def unjoin_speakers(self):
        """Unjoin speakers"""
        return client.command_service(
            "script",
            "turn_on",
            {"entity_id": "script.unjoin_speakers"},
        )

    def group_commands(self) -> Iterable[Callable]:
        return [self.join_speakers, self.unjoin_speakers]
