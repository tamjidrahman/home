"""The home command, run as a person runs it."""

import os
import shutil
import subprocess
import sys
from pathlib import Path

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
