from homeassistant import client
from homeassistant.commandable import Commandable


class AdaptiveLighting(Commandable):
    """The Adaptive Lighting integration, which follows the sun with every light it was given.

    It is one switch for the house. A room's own automation, which turns its
    lights on when someone is there, is Light's autolight.
    """

    def __init__(self, entity_id: str):
        self._entity_id = entity_id

    @property
    def entity_id(self) -> str:
        return self._entity_id

    @property
    def name(self) -> str:
        return "house"

    def status(self, verbose: bool = False) -> dict:
        """Whether lights are following the sun."""
        raw_status = client.get_entity_status(self.entity_id)
        return raw_status if verbose else self._reading(raw_status)

    def _reading(self, raw_status: dict) -> dict:
        return {"status": raw_status["state"]}

    def on(self):
        """Let lights follow the sun."""
        return client.command_service("switch", "turn_on", {"entity_id": self.entity_id})

    def off(self):
        """Leave lights as they are set."""
        return client.command_service("switch", "turn_off", {"entity_id": self.entity_id})
