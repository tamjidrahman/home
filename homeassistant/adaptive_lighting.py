from homeassistant import client
from homeassistant.commandable import Commandable


class AdaptiveLighting(Commandable):
    """The Adaptive Lighting integration, which follows the sun with every light it was given.

    It is one switch for the house. A room's own automation, which turns its
    lights on when someone is there, is Light's autolight.
    """

    def __init__(self, entity_id: str, sleep_entity_id: str):
        self._entity_id = entity_id
        self.sleep_entity_id = sleep_entity_id

    @property
    def entity_id(self) -> str:
        return self._entity_id

    @property
    def name(self) -> str:
        return "house"

    def status(self, verbose: bool = False) -> dict:
        """Whether lights are following the sun."""
        raw_status = client.get_entity_status(self.entity_id)
        if verbose:
            return raw_status
        return self._reading(raw_status, client.get_entity_status(self.sleep_entity_id))

    def _reading(self, raw_status: dict, raw_sleep: dict) -> dict:
        return {"status": raw_status["state"], "sleep_status": raw_sleep["state"]}

    def on(self):
        """Let lights follow the sun."""
        return client.command_service("switch", "turn_on", {"entity_id": self.entity_id})

    def off(self):
        """Leave lights as they are set."""
        return client.command_service("switch", "turn_off", {"entity_id": self.entity_id})

    def enable_sleepmode(self):
        """Keep the lights that follow the sun as they are set for the night."""
        return client.command_service("switch", "turn_on", {"entity_id": self.sleep_entity_id})

    def disable_sleepmode(self):
        """Let them follow the sun again."""
        return client.command_service("switch", "turn_off", {"entity_id": self.sleep_entity_id})
