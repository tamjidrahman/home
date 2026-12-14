from homeassistant import client
from homeassistant.commandable import Commandable


class Thermostat(Commandable):
    def __init__(self, entity_id):
        self._entity_id = entity_id

    @property
    def entity_id(self):
        return self._entity_id

    @property
    def name(self):
        # override readable name
        return "thermostat"

    def set(self, temperature: float):
        """Set the temperature"""
        return client.command_service(
            "climate",
            "set_temperature",
            {
                "entity_id": self.entity_id,
                "temperature": temperature,
            },
        )

    def set_range(self, low: float, high: float):
        """Set the low and high of the heat-and-cool range"""
        return client.command_service(
            "climate",
            "set_temperature",
            {
                "entity_id": self.entity_id,
                "target_temp_low": low,
                "target_temp_high": high,
            },
        )

    def status(self, verbose: bool = False) -> dict:
        """Get status of the thermostat."""
        raw_status = client.get_entity_status(self.entity_id)

        if verbose:
            return raw_status

        return self._reading(raw_status)

    def _reading(self, raw_status: dict) -> dict:
        return {
            # An unavailable thermostat reports neither.
            "temperature": raw_status["attributes"].get("current_temperature"),
            "target_temperature": raw_status["attributes"].get("temperature"),
            "mode": raw_status["state"],
        }
