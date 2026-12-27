"""The whole house at once, for the page, Claude and the home command."""

from homeassistant import client
from homeassistant.adaptive_lighting import AdaptiveLighting
from homeassistant.door import Door
from homeassistant.light import Light
from homeassistant.speaker import Speaker, queue_position
from homeassistant.thermostat import Thermostat
from homeassistant.vacuum import Vacuum

# Stands for an entity Home Assistant does not list, so that one missing device
# reads as unavailable and hides no other.
_MISSING = {"state": "unavailable", "attributes": {}}


def read_house(
    lights: list[Light],
    adaptive_lightings: list[AdaptiveLighting],
    speakers: list[Speaker],
    thermostats: list[Thermostat],
    vacuums: list[Vacuum],
    doors: list[Door],
) -> dict:
    """Every device, from one Home Assistant read."""
    states = client.get_states()

    def raw(entity_id):
        return states.get(entity_id, _MISSING)

    def light(device):
        return {
            **device._reading(raw(device.entity_id), raw(device.autolight_entity_id)),
            # Rooms that share an automation switch together.
            "automation": device.autolight_entity_id,
        }

    def speaker(device):
        reading = raw(device.entity_id)
        # A group is named by its leader, which Home Assistant lists first.
        members = reading["attributes"].get("group_members") or [device.entity_id]
        return {
            **device._reading(reading),
            "group": members[0].removeprefix("media_player."),
            "artwork": reading["attributes"].get("entity_picture"),
            "queue_position": queue_position(reading),
            "queue_size": reading["attributes"].get("queue_size"),
            "shuffle": reading["attributes"].get("shuffle"),
        }

    def thermostat(device):
        reading = raw(device.entity_id)
        return {
            **device._reading(reading),
            "target_temperature_low": reading["attributes"].get("target_temp_low"),
            "target_temperature_high": reading["attributes"].get("target_temp_high"),
            "action": reading["attributes"].get("hvac_action"),
        }

    def vacuum(device):
        reading = raw(device.entity_id)
        drawn = raw(device.map_id)["state"] if device.map_id else "unavailable"
        rooms = (reading["attributes"].get("rooms") or {}).get("Map 1", [])
        features = reading["attributes"].get("supported_features") or 0
        return {
            **device._reading(reading),
            "rooms": [room["name"] for room in rooms],
            "can_pause": bool(features & Vacuum.PAUSE),
            "can_return": bool(features & Vacuum.RETURN_HOME),
            # When the map was last drawn, so a new one is fetched only then.
            "map_drawn": None if drawn in ("unavailable", "unknown") else drawn,
        }

    def door(device):
        lock = raw(device.lock_id) if device.lock_id else None
        return device._reading(raw(device.entity_id), lock)

    return {
        "light": {device.name: light(device) for device in lights},
        "adaptive_lighting": {
            device.name: device._reading(raw(device.entity_id), raw(device.sleep_entity_id)) for device in adaptive_lightings
        },
        "speaker": {device.name: speaker(device) for device in speakers},
        "thermostat": {device.name: thermostat(device) for device in thermostats},
        "vacuum": {device.name: vacuum(device) for device in vacuums},
        "door": {device.name: door(device) for device in doors},
    }
