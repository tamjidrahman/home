import enum
from functools import cache

import homeassistant.client as client
from homeassistant.commandable import Commandable


@cache
def get_room_data(entity_id: str):
    """Lazily fetch room data from vacuum."""
    status = client.get_entity_status(entity_id)
    room_map = status["attributes"]["rooms"]["Map 1"]

    names = {}
    room_ids = {}
    for room in room_map:
        names[room["name"]] = room["name"]
        room_ids[room["name"]] = room["id"]

    # type=str so members are str subclasses — lets FastAPI render a
    # dropdown for them and lets clean_room look them up in room_ids by value.
    Room = enum.Enum("Room", names, type=str)
    return Room, room_ids


class Vacuum(Commandable):
    # Home Assistant's bits for what a vacuum can do.
    PAUSE = 4
    RETURN_HOME = 16

    def __init__(self, entity_id: str, map_id: str | None = None):
        self._entity_id = entity_id
        self.map_id = map_id
        self.segments = {
            "kitchen": 6,
        }

    @property
    def entity_id(self) -> str:
        return self._entity_id

    def status(self, verbose: bool = False) -> dict:
        """Get status of the vacuum."""

        raw_status = client.get_entity_status(self.entity_id)

        if verbose:
            return raw_status

        return self._reading(raw_status)

    def _reading(self, raw_status: dict) -> dict:
        return {"status": raw_status["state"]}

    def start(self):
        """Start the vacuum."""
        client.command_service("vacuum", "start", {"entity_id": self.entity_id})

    def stop(self):
        """Stop the vacuum."""
        client.command_service("vacuum", "stop", {"entity_id": self.entity_id})

    def pause(self):
        """Pause the vacuum where it is."""
        client.command_service("vacuum", "pause", {"entity_id": self.entity_id})

    def return_home(self):
        """Send the vacuum back to its dock."""
        client.command_service("vacuum", "return_to_base", {"entity_id": self.entity_id})

    def clean_room(self, rooms: list[str]):
        """Clean the specified rooms."""
        _, room_ids = get_room_data(self.entity_id)
        client.command_service(
            "dreame_vacuum",
            "vacuum_clean_segment",
            {
                "entity_id": self.entity_id,
                "segments": [room_ids[room] for room in rooms],
            },
        )
