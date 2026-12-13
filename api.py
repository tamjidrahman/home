import os
import inspect
from enum import Enum
from pathlib import Path
from typing import get_args, get_origin
from fastapi import FastAPI, Query, Request
from fastapi.responses import JSONResponse
import jwt
import toml
from starlette.middleware.base import BaseHTTPMiddleware
from fastapi.middleware.cors import CORSMiddleware

from homeassistant import client
from homeassistant.commandable import CommandableGroup
from homeassistant.door import Door
from homeassistant.light import Light, LightGroup
from homeassistant.speaker import Speaker, SpeakerGroup
from homeassistant.thermostat import Thermostat
from homeassistant.vacuum import Vacuum, get_room_data


def signed_in(assertion: str) -> bool:
    """Whether Authentik signed this for the home application.

    The page's vhost adds it after a sign-in, but the API's own port and vhost
    are reachable without one, so only the signature is trusted.
    """
    client_id = os.getenv("AUTHENTIK_CLIENT_ID")
    client_secret = os.getenv("AUTHENTIK_CLIENT_SECRET")
    if not (assertion and client_id and client_secret):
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


class TokenAuthMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        # Schema + docs are public — /openapi.json already exposes the full
        # surface, so locking the rendered UIs adds no security.
        if request.url.path in ("/health", "/openapi.json", "/docs", "/redoc"):
            return await call_next(request)

        auth_header = request.headers.get("Authorization", "")
        # An empty bearer would fall back to the service token.
        token = auth_header[7:].strip() if auth_header.startswith("Bearer ") else ""
        if token:
            client.set_token(token)
        elif not signed_in(request.headers.get("X-authentik-jwt", "")):
            return JSONResponse(
                status_code=401,
                content={"detail": "Sign in, or send a Bearer token"}
            )
        # A signed-in request leaves the token unset, which means the service token.

        return await call_next(request)


app = FastAPI()
app.add_middleware(TokenAuthMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Frontend URL (Next.js dev server)
    allow_credentials=False,
    allow_methods=["*"],  # Allow all HTTP methods (GET, POST, etc)
    allow_headers=["*"],  # Allow all headers (e.g. Authorization, Content-Type)
)


@app.exception_handler(client.HomeAssistantError)
def home_assistant_error(request: Request, error: client.HomeAssistantError):
    # Only a caller's own token is the caller's fault.
    caller_token = isinstance(error, client.TokenRefused) and not error.service_token
    return JSONResponse(status_code=401 if caller_token else 502, content={"detail": str(error)})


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

""" Lights """
lights = [Light(light["entity_id"], light["automation"]) for light in config["lights"]]
register_routes("light", lights, app)

""" Speakers """
speakers = [Speaker(s["entity_id"]) for s in config["speakers"]]
register_routes("speaker", speakers, app)

""" Thermostat """
thermostats = [Thermostat(config["thermostat"]["entity_id"])]
register_routes("thermostat", thermostats, app)

""" Vacuum """
vacuums = [Vacuum(config["vacuum"]["entity_id"])]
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


# Tell Swagger / Redoc about the bearer scheme the TokenAuthMiddleware
# enforces, so /docs shows the Authorize button and "Try it out" sends
# the token. The middleware still does the actual check.
from fastapi.openapi.utils import get_openapi

_PUBLIC_PATHS = {"/health", "/openapi.json", "/docs", "/redoc"}


def custom_openapi():
    if app.openapi_schema:
        return app.openapi_schema
    schema = get_openapi(title=app.title, version=app.version, routes=app.routes)
    schema.setdefault("components", {})["securitySchemes"] = {
        "BearerAuth": {"type": "http", "scheme": "bearer"}
    }
    for path, methods in schema["paths"].items():
        if path in _PUBLIC_PATHS:
            continue
        for op in methods.values():
            op.setdefault("security", []).append({"BearerAuth": []})
    app.openapi_schema = schema
    return schema


app.openapi = custom_openapi
