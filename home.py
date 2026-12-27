import json
from functools import wraps
from pathlib import Path

import toml
import typer

from homeassistant.adaptive_lighting import AdaptiveLighting
from homeassistant.commandable import CommandableGroup
from homeassistant.door import Door
from homeassistant.house import read_house
from homeassistant.light import Light, LightGroup
from homeassistant.speaker import Speaker, SpeakerGroup
from homeassistant.thermostat import Thermostat
from homeassistant.vacuum import Vacuum

# Typer's tracebacks print local variables, among them the Home Assistant token.
app = typer.Typer(pretty_exceptions_show_locals=False)


def cli_wrapper(func):
    @wraps(func)
    def wrapper(*args, **kwargs):
        ret = func(*args, **kwargs)

        if ret is not None:
            typer.echo(json.dumps(ret))

        return ret

    return wrapper


def load_config(config_file=Path.home() / ".config/home/config.toml"):
    config_path = Path(config_file)
    if not config_path.exists():
        raise FileNotFoundError(f"Configuration file {config_file} not found.")
    return toml.load(config_path)


config = load_config()

""" Light"""
light_app = typer.Typer(name="light", help="Light commands")
lightgroup = LightGroup(
    [Light(light["entity_id"], light["automation"]) for light in config["lights"]]
)

for command in map(cli_wrapper, lightgroup.get_commands()):
    light_app.command()(command)

app.add_typer(light_app)

""" Adaptive Lighting"""
adaptive_lighting_app = typer.Typer(name="adaptive-lighting", help="Adaptive Lighting commands, for the whole house")

adaptive_lighting = AdaptiveLighting(
    config["adaptive_lighting"]["entity_id"], config["adaptive_lighting"]["sleep_entity_id"]
)
for command in map(cli_wrapper, adaptive_lighting.get_commands()):
    adaptive_lighting_app.command()(command)

app.add_typer(adaptive_lighting_app)

""" Speaker"""
speaker_app = typer.Typer(name="speaker", help="Speaker commands")

speakergroup = SpeakerGroup(
    [Speaker(speaker["entity_id"]) for speaker in config["speakers"]]
)


for command in map(cli_wrapper, speakergroup.get_commands()):
    speaker_app.command()(command)

app.add_typer(speaker_app)

""" Thermostat"""
thermostat_app = typer.Typer(name="thermostat", help="Thermostat commands")

thermostat = Thermostat(config["thermostat"]["entity_id"])
for command in map(cli_wrapper, thermostat.get_commands()):
    thermostat_app.command(command.__name__)(command)


app.add_typer(thermostat_app)


""" Vacuum"""
vacuum_app = typer.Typer(name="vacuum", help="Vacuum commands")

vacuum = Vacuum(config["vacuum"]["entity_id"], map_id=config["vacuum"].get("map_id"))
for command in map(cli_wrapper, vacuum.get_commands()):
    vacuum_app.command(command.__name__)(command)


app.add_typer(vacuum_app)

""" Doors"""
door_app = typer.Typer(name="door", help="Door commands")
doorgroup = CommandableGroup(
    [Door(door["entity_id"], lock_id=door.get("lock_id")) for door in config["doors"]]
)

for command in map(cli_wrapper, doorgroup.get_commands()):
    door_app.command(command.__name__)(command)

app.add_typer(door_app)

""" House"""


@app.command()
@cli_wrapper
def status():
    """Get status of every device in the house, in one read."""
    house = read_house(
        lightgroup.commandables,
        [adaptive_lighting],
        speakergroup.commandables,
        [thermostat],
        [vacuum],
        doorgroup.commandables,
    )
    for speaker in house["speaker"].values():
        # The artwork's address carries a key to Home Assistant.
        del speaker["artwork"]
    return house


if __name__ == "__main__":
    app()
