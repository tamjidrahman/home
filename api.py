import os
import inspect
import time
from enum import Enum
from contextlib import asynccontextmanager
from functools import cache
from pathlib import Path
from typing import Annotated, get_args, get_origin
from urllib.parse import urlsplit
from fastapi import FastAPI, HTTPException, Query, Request, Response
from fastapi.responses import JSONResponse
import jwt
import toml
from mcp.server.transport_security import TransportSecuritySettings
from starlette.concurrency import run_in_threadpool
from starlette.middleware.base import BaseHTTPMiddleware

import dictation
import music_ask
import spotify
from homeassistant import client, mcp_server
from homeassistant.adaptive_lighting import AdaptiveLighting
from homeassistant.commandable import CommandableGroup
from homeassistant.door import Door
from homeassistant.floorplan import floor_plan
from homeassistant.house import read_house
from homeassistant.light import Light, LightGroup
from homeassistant.speaker import NotPlayableError, QueueChangedError, Speaker, SpeakerGroup
from homeassistant.thermostat import Thermostat
from homeassistant.vacuum import Vacuum, get_room_data


def from_the_house(request: Request) -> bool:
    """Whether this came by a name that only the house and the VPN can reach.

    The relay passes on public names alone, so a request from the internet never
    carries one of these. The header is one that another website, open in someone's
    browser at home, cannot add: that takes a permission this API never gives.
    """
    names = {name for name in os.getenv("HOUSE_NAMES", "").split(",") if name}
    return request.headers.get("host", "").lower() in names and "x-home-request" in request.headers


def signed_in(assertion: str) -> bool:
    """Whether Authentik signed this for the home application.

    The API's own port and vhost ask for no sign-in, and Caddy drops the page
    vhost's sign-in while Authentik is unhealthy, so only the signature is trusted.
    """
    client_id = os.getenv("AUTHENTIK_CLIENT_ID")
    client_secret = os.getenv("AUTHENTIK_CLIENT_SECRET")
    # HS256 needs a key of 32 bytes or more (RFC 7518), which also refuses a
    # placeholder such as the "<no value>" a template writes for a missing field.
    if not (assertion and client_id and client_secret and len(client_secret) >= 32):
        return False
    try:
        # A proxy provider has no signing key: Authentik signs with its client secret.
        jwt.decode(
            assertion,
            client_secret,
            algorithms=["HS256"],
            audience=client_id,
            options={"require": ["exp", "aud"]},
        )
    except jwt.InvalidTokenError as error:
        print(f"warning: refused a sign-in assertion ({error})")
        return False
    return True


class SignInCheckError(Exception):
    """Authentik's keys could not be read, so a sign-in cannot be judged."""


@cache
def _signing_keys(issuer: str) -> jwt.PyJWKClient:
    return jwt.PyJWKClient(f"{issuer}jwks/", timeout=5)


def phone_signed_in(authorization: str) -> bool:
    """Whether Authentik issued this bearer token to the phone app.

    The phone has no gateway to add an assertion, so it signs in to an Authentik
    application of its own. That one is a public client with no secret, so its
    tokens are checked against Authentik's published keys.
    """
    return _bearer_holds(authorization, os.getenv("PHONE_OIDC_ISSUER"), os.getenv("PHONE_OIDC_CLIENT_ID"))


def claude_signed_in(authorization: str) -> bool:
    """Whether Authentik issued this bearer token to Claude, which opens MCP_PATH alone."""
    return _bearer_holds(authorization, MCP_ISSUER, os.getenv("MCP_OIDC_CLIENT_ID"))


def _bearer_holds(authorization: str, issuer: str | None, client_id: str | None) -> bool:
    scheme, _, token = authorization.partition(" ")
    if not (issuer and client_id and token and scheme.lower() == "bearer"):
        return False
    try:
        # Read before the keys are asked for, so that a token of another kind
        # costs no request to Authentik.
        if jwt.get_unverified_header(token).get("alg") != "RS256":
            return False
        jwt.decode(
            token,
            _signing_keys(issuer).get_signing_key_from_jwt(token),
            algorithms=["RS256"],
            audience=client_id,
            issuer=issuer,
            options={"require": ["exp", "aud", "iss"]},
        )
    except jwt.PyJWKClientConnectionError as error:
        raise SignInCheckError("Authentik is not answering") from error
    except jwt.PyJWTError as error:
        print(f"warning: refused a bearer token for {client_id} ({error})")
        return False
    return True


# Claude's way in, and the only part of this API on the internet: the relay serves
# MCP_URL's host to anyone. Unset, there is no such way in.
MCP_URL = os.getenv("MCP_URL")
MCP_ISSUER = os.getenv("MCP_OIDC_ISSUER")
MCP_HOST = urlsplit(MCP_URL).hostname if MCP_URL else None
MCP_PATH = "/mcp"
# Tells Claude where to sign in, so it is read before any sign-in (RFC 9728).
MCP_METADATA_PATH = f"/.well-known/oauth-protected-resource{MCP_PATH}"


class SignInMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        path = request.scope["path"]
        host = request.headers.get("host", "").rsplit(":", 1)[0].rstrip(".").lower()
        # Claude's paths answer on the public name and nothing else does. The name
        # only ever takes away: a caller who makes one up still needs a sign-in.
        if (host == MCP_HOST) != (path in (MCP_PATH, MCP_METADATA_PATH)):
            return JSONResponse(status_code=404, content={"detail": "Not Found"})
        if path == MCP_METADATA_PATH:
            return await call_next(request)
        if path == MCP_PATH:
            return await self.for_claude(request, call_next)

        # Nomad's health check has no sign-in to send. The router's own path is
        # compared: request.url is built from the caller's Host header.
        if request.scope["path"] == "/health":
            return await call_next(request)

        if not from_the_house(request) and not signed_in(request.headers.get("X-authentik-jwt", "")):
            try:
                # Reads Authentik's keys now and then, which would hold up every request.
                allowed = await run_in_threadpool(phone_signed_in, request.headers.get("Authorization", ""))
            except SignInCheckError as error:
                # Not a 401: the phone would drop a sign-in that may be good.
                return JSONResponse(status_code=503, content={"detail": str(error)})
            if not allowed:
                return JSONResponse(status_code=401, content={"detail": "Sign in first"})

        return await call_next(request)

    async def for_claude(self, request: Request, call_next):
        try:
            allowed = await run_in_threadpool(claude_signed_in, request.headers.get("Authorization", ""))
        except SignInCheckError as error:
            return JSONResponse(status_code=503, content={"detail": str(error)})
        if allowed:
            return await call_next(request)
        where = f"https://{MCP_HOST}{MCP_METADATA_PATH}"
        return JSONResponse(
            status_code=401,
            content={"detail": "Sign in first"},
            headers={"WWW-Authenticate": f'Bearer resource_metadata="{where}"'},
        )


@asynccontextmanager
async def lifespan(app: FastAPI):
    if not MCP_URL:
        yield
        return
    async with claude_tools.session_manager.run():
        yield


app = FastAPI(lifespan=lifespan)
app.add_middleware(SignInMiddleware)


@app.exception_handler(client.HomeAssistantError)
def home_assistant_error(request: Request, error: client.HomeAssistantError):
    return JSONResponse(status_code=502, content={"detail": str(error)})


@app.exception_handler(spotify.SpotifyError)
def spotify_error(request: Request, error: spotify.SpotifyError):
    status_code = 503 if isinstance(error, spotify.NotSetUpError) else 502
    return JSONResponse(status_code=status_code, content={"detail": str(error)})


@app.exception_handler(music_ask.AskError)
def ask_error(request: Request, error: music_ask.AskError):
    status_code = 503 if isinstance(error, music_ask.NotSetUpError) else 502
    return JSONResponse(status_code=status_code, content={"detail": str(error)})


@app.exception_handler(dictation.DictationError)
def dictation_error(request: Request, error: dictation.DictationError):
    status_code = {dictation.NotSetUpError: 503, dictation.NotARecordingError: 422}.get(type(error), 502)
    return JSONResponse(status_code=status_code, content={"detail": str(error)})


@app.exception_handler(NotPlayableError)
def not_playable(request: Request, error: NotPlayableError):
    return JSONResponse(status_code=422, content={"detail": str(error)})


@app.exception_handler(QueueChangedError)
def queue_changed(request: Request, error: QueueChangedError):
    return JSONResponse(status_code=409, content={"detail": str(error)})


@app.get("/health")
def health():
    return {"status": "ok"}


def load_config():
    config_file = os.getenv("HOME_CONFIG_PATH", Path.home() / ".config/home/config.toml")
    config_path = Path(config_file)
    if not config_path.exists():
        raise FileNotFoundError(f"Configuration file {config_file} not found.")
    return toml.load(config_path)


config = load_config()


from makefun import create_function, with_signature

_TYPE_MAP = {int: "number", float: "number", bool: "boolean", str: "string"}


def _describe_params(cmd, param_overrides=None):
    param_overrides = param_overrides or {}
    params = []
    for name, param in inspect.signature(cmd).parameters.items():
        if name == "self":
            continue
        annotation = param_overrides.get(name, param.annotation)
        default = param.default if param.default is not inspect.Parameter.empty else None
        # list[SomeEnum] from param_overrides becomes a multi-select with choices.
        if get_origin(annotation) is list:
            (inner,) = get_args(annotation) or (str,)
            if isinstance(inner, type) and issubclass(inner, Enum):
                params.append({
                    "name": name,
                    "type": "string",
                    "default": default,
                    "choices": [e.value for e in inner],
                    "multi": True,
                })
                continue
        type_str = _TYPE_MAP.get(annotation, "string")
        params.append({"name": name, "type": type_str, "default": default})
    return params


def register_routes(entity_name: str, devices, app: FastAPI, param_overrides: dict | None = None):
    param_overrides = param_overrides or {}
    device_lookup = {device.name: device for device in devices}
    commands = [cmd for cmd in devices[0].get_commands()]  # assume uniform

    # Built at server start so /docs renders a dropdown of valid names per
    # entity instead of a free-form string list.
    names_enum = Enum(
        f"{entity_name.capitalize()}Name",
        {n: n for n in device_lookup},
        type=str,
    )

    @app.get(f"/{entity_name}/commands", tags=[entity_name])
    def get_commands():
        return [{"name": cmd.__name__, "params": _describe_params(cmd, param_overrides)} for cmd in commands]

    for cmd in commands:
        cmd_name = cmd.__name__
        route = f"/{entity_name}/{cmd_name}"
        sig = inspect.signature(cmd)

        parameters = [
            inspect.Parameter(
                name="names",
                kind=inspect.Parameter.KEYWORD_ONLY,
                default=Query(None, alias=entity_name),
                annotation=list[names_enum] | None,
            )
        ]

        for name, param in sig.parameters.items():
            if name == "self":
                continue
            if name in param_overrides:
                annotation = param_overrides[name]
            else:
                annotation = param.annotation if param.annotation is not inspect.Parameter.empty else str
            default = param.default if param.default is not inspect.Parameter.empty else ...
            parameters.append(
                inspect.Parameter(
                    name=name,
                    kind=inspect.Parameter.KEYWORD_ONLY,
                    default=Query(default),
                    annotation=annotation,
                )
            )

        new_sig = inspect.Signature(parameters)

        def make_logic(cmd):
            def logic(**kwargs):
                selected_names = kwargs.pop("names", None)
                # names_enum members are str subclasses, but use .value to be
                # explicit when looking them up in device_lookup.
                selected = (
                    [device_lookup[n.value] for n in selected_names if n.value in device_lookup]
                    if selected_names else device_lookup.values()
                )
                result = {}
                for device in selected:
                    method = getattr(device, cmd.__name__)
                    result[device.name] = method(**kwargs)
                return result
            return logic

        logic_fn = make_logic(cmd)

        # ✅ Wrap with FastAPI-compatible signature
        handler = with_signature(new_sig)(logic_fn)

        method = app.get if cmd_name == "status" else app.post
        method(route, tags=[entity_name])(handler)


@app.get("/home", tags=["home"])
def home():
    """Every device, from one Home Assistant read, for the page."""
    return read_house(lights, adaptive_lightings, speakers, thermostats, vacuums, doors)


""" Lights """
lights = [Light(light["entity_id"], light["automation"]) for light in config["lights"]]
register_routes("light", lights, app)

""" Adaptive Lighting """
adaptive_lightings = [
    AdaptiveLighting(config["adaptive_lighting"]["entity_id"], config["adaptive_lighting"]["sleep_entity_id"])
]
register_routes("adaptive_lighting", adaptive_lightings, app)

""" Speakers """
speakers = [Speaker(s["entity_id"]) for s in config["speakers"]]
register_routes("speaker", speakers, app)


@app.get("/music/search", tags=["music"])
def music_search(query: Annotated[str, Query(min_length=1, max_length=100)]):
    """Songs, albums and playlists on Spotify, for a speaker's play_spotify."""
    return spotify.search(query)


@app.get("/music/queue", tags=["music"])
def music_queue(speaker: str):
    """What plays next on a speaker's group. Ask the one that leads it."""
    device = next((device for device in speakers if device.name == speaker), None)
    if device is None:
        raise HTTPException(status_code=404, detail="No such speaker")
    return device._upcoming(limit=100)


""" Thermostat """
thermostats = [Thermostat(config["thermostat"]["entity_id"])]
register_routes("thermostat", thermostats, app)

""" Vacuum """
vacuums = [Vacuum(config["vacuum"]["entity_id"], map_id=config["vacuum"].get("map_id"))]


@app.get("/vacuum/{name}/map", tags=["vacuum"])
def vacuum_map(name: str, response: Response):
    """The rooms as outlines, with the dock and the vacuum, for the phone to draw."""
    device = next((device for device in vacuums if device.name == name), None)
    if device is None or device.map_id is None:
        raise HTTPException(status_code=404, detail="No map for this vacuum")
    # It shows the inside of the house, so nothing on the way may keep a copy.
    response.headers["Cache-Control"] = "no-store"
    scan = client.get_vacuum_scan(device.map_id)
    try:
        return floor_plan(scan)
    except (LookupError, TypeError, ValueError) as error:
        # The integration documents no format, so an update may change it.
        raise client.HomeAssistantError("The vacuum's map can't be read") from error


# Try to type clean_room's `rooms` arg as the live Room enum so /docs gets
# a dropdown. Needs SERVICE_HOMEASSISTANT_TOKEN to be set in the api container
# env; falls back to list[str] if it's missing or HA is unreachable at boot.
vacuum_overrides = {}
try:
    Room, _ = get_room_data(vacuums[0].entity_id)
    vacuum_overrides["rooms"] = list[Room]
except Exception as e:
    print(f"warning: could not build vacuum Room enum at startup ({e}); falling back to list[str]")
register_routes("vacuum", vacuums, app, param_overrides=vacuum_overrides)

""" Doors """
doors = [Door(d["entity_id"], lock_id=d.get("lock_id")) for d in config["doors"]]
register_routes("door", doors, app)

""" Claude """
claude_tools = mcp_server.build(home, lights, adaptive_lightings[0], speakers, thermostats[0], vacuums[0])


async def _recording(request: Request) -> bytes:
    """The request's body, let go as soon as it is longer than any recording should be."""
    body = bytearray()
    async for part in request.stream():
        body += part
        if len(body) > dictation.MOST_BYTES:
            raise HTTPException(status_code=413, detail="That recording is too long")
    return bytes(body)


@app.post("/music/ask", tags=["music"])
async def music_ask_for(
    request: Request, speaker: str, words: Annotated[str | None, Query(min_length=1, max_length=500)] = None
):
    """Do what someone said about the music, on the group they are looking at.

    Send either `words`, or a WAV recording of them as the body. A recording's answer
    also gives the words that were `heard`.
    """
    if speaker not in {device.name for device in speakers}:
        raise HTTPException(status_code=404, detail="No such speaker")
    if words is not None:
        house = await run_in_threadpool(home)
        return await music_ask.ask(claude_tools, words, speaker, house["speaker"])

    recording = await _recording(request)
    if not recording:
        raise HTTPException(status_code=422, detail="Send words or a recording")
    started = time.monotonic()
    heard = (await run_in_threadpool(dictation.hear, recording))[:500]
    if not heard:
        return {"heard": "", "said": "I didn't catch that. Try again?", "changed": False}
    house = await run_in_threadpool(home)
    # Listening comes out of the same time, so that the page still hears how it went.
    seconds = music_ask.SECONDS - (time.monotonic() - started)
    return {"heard": heard, **await music_ask.ask(claude_tools, heard, speaker, house["speaker"], seconds)}


if MCP_URL:
    # Each request stands alone, so a deploy cuts off no session.
    app.router.routes.extend(
        claude_tools.streamable_http_app(
            streamable_http_path=MCP_PATH,
            stateless_http=True,
            json_response=True,
            transport_security=TransportSecuritySettings(allowed_hosts=[MCP_HOST]),
        ).routes
    )

    @app.get(MCP_METADATA_PATH, include_in_schema=False)
    def mcp_metadata():
        return {
            "resource": MCP_URL,
            "authorization_servers": [MCP_ISSUER],
            # The last keeps Claude signed in.
            "scopes_supported": ["openid", "offline_access"],
            "bearer_methods_supported": ["header"],
        }
