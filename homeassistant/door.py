from typing import Optional

from homeassistant import client
from homeassistant.commandable import Commandable


# Home Assistant also says "unavailable" for a sensor that has dropped out and
# "unknown" for one with no value yet, so only its own two words are a reading.
SENSOR_STATES = {"on": "open", "off": "closed"}


class Door(Commandable):
    def __init__(self, entity_id: str, lock_id: Optional[str] = None):
        self._entity_id = entity_id
        self.lock_id = lock_id

    @property
    def entity_id(self) -> str:
        return self._entity_id

    @property
    def name(self) -> str:
        return self.entity_id[len("binary_sensor.") : -len("_sensor")]

    def status(self, verbose: bool = False):
        raw_status = client.get_entity_status(self.entity_id)
        if self.lock_id:
            raw_status["lock_status"] = client.get_entity_status(self.lock_id)

        if verbose:
            return raw_status

        return self._reading(raw_status, raw_status.get("lock_status"))

    def _reading(self, raw_status: dict, lock_status: Optional[dict] = None) -> dict:
        status = {
            "state": SENSOR_STATES.get(raw_status["state"], "unavailable"),
        }

        if self.lock_id:
            lock = lock_status["state"]
            status["lock_status"] = "unavailable" if lock == "unknown" else lock

        return status
