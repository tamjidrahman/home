"""The home command, run as a person runs it."""

import json
import os
import shutil
import subprocess
import sys
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from threading import Thread

import pytest

ROOT = Path(__file__).parent.parent


# Intent: a failing command must not print the Home Assistant token.
def test_a_failed_command_does_not_print_the_token(tmp_path):
    config = tmp_path / ".config/home/config.toml"
    config.parent.mkdir(parents=True)
    shutil.copy(ROOT / "config.toml", config)
    token = "llat-3f9c1a7e5b2d8064" + "k" * 160
    env = {
        **os.environ,
        "HOME": str(tmp_path),
        "COLUMNS": "200",
        "HOMEASSISTANT_URL": "http://127.0.0.1:9",
        "SERVICE_HOMEASSISTANT_TOKEN": token,
    }

    run = subprocess.run(
        [sys.executable, "-c", "from home import app; app()", "vacuum", "status"],
        cwd=ROOT, env=env, capture_output=True, text=True, timeout=60,
    )

    assert run.returncode != 0
    assert "Home Assistant is not answering" in run.stdout + run.stderr
    assert token[:12] not in run.stdout + run.stderr


@pytest.fixture
def ha():
    """A Home Assistant that lists one speaker and records each request."""

    class Handler(BaseHTTPRequestHandler):
        def answer(self):
            body = self.rfile.read(int(self.headers.get("Content-Length", 0)))
            server.calls.append((self.command, self.path, json.loads(body) if body else None))
            kitchen = {
                "entity_id": "media_player.kitchen",
                "state": "playing",
                "attributes": {"entity_picture": "/api/media_player_proxy/x?token=artwork-key"},
            }
            reply = json.dumps([kitchen] if self.path == "/api/states" else []).encode()
            self.send_response(200)
            self.send_header("Content-Length", str(len(reply)))
            self.end_headers()
            self.wfile.write(reply)

        do_GET = do_POST = answer

        def log_message(self, *args):
            pass

    server = HTTPServer(("127.0.0.1", 0), Handler)
    server.calls = []
    Thread(target=server.serve_forever, daemon=True).start()
    yield server
    server.shutdown()
    server.server_close()


def run_home(tmp_path, ha, *args):
    config = tmp_path / ".config/home/config.toml"
    config.parent.mkdir(parents=True)
    shutil.copy(ROOT / "config.toml", config)
    env = {
        **os.environ,
        "HOME": str(tmp_path),
        "HOMEASSISTANT_URL": f"http://127.0.0.1:{ha.server_port}",
        "SERVICE_HOMEASSISTANT_TOKEN": "token",
    }
    return subprocess.run(
        [sys.executable, "-c", "from home import app; app()", *args],
        cwd=ROOT, env=env, capture_output=True, text=True, timeout=60,
    )


# Intent: the whole house comes from one read, without the artwork's key.
def test_status_is_one_read_of_every_device(tmp_path, ha):
    run = run_home(tmp_path, ha, "status")

    assert run.returncode == 0, run.stderr
    house = json.loads(run.stdout)
    assert set(house) == {"light", "adaptive_lighting", "speaker", "thermostat", "vacuum", "door"}
    assert house["speaker"]["kitchen"]["status"] == "playing"
    assert "artwork-key" not in run.stdout
    assert ha.calls == [("GET", "/api/states", None)]


@pytest.mark.parametrize(
    "command, service, entity",
    [
        ("on", "turn_on", "switch.adaptive_lighting_adaptive_lighting"),
        ("off", "turn_off", "switch.adaptive_lighting_adaptive_lighting"),
        ("enable-sleepmode", "turn_on", "switch.adaptive_lighting_sleep_mode_adaptive_lighting"),
        ("disable-sleepmode", "turn_off", "switch.adaptive_lighting_sleep_mode_adaptive_lighting"),
    ],
)
def test_adaptive_lighting_is_switched(tmp_path, ha, command, service, entity):
    run = run_home(tmp_path, ha, "adaptive-lighting", command)

    assert run.returncode == 0, run.stderr
    assert ha.calls == [("POST", f"/api/services/switch/{service}", {"entity_id": entity})]
