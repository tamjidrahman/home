"""The connection to Home Assistant, over real sockets."""

import json
import socket
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import pytest

from homeassistant import client


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"  # keeps the connection open, as Home Assistant does

    def do_GET(self):
        body = json.dumps({"state": "on"}).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):
        pass


class HomeAssistant(ThreadingHTTPServer):
    def __init__(self, port=0):
        self.connections = []
        super().__init__(("127.0.0.1", port), Handler)
        threading.Thread(target=self.serve_forever, daemon=True).start()

    def process_request(self, request, address):
        self.connections.append(request)
        super().process_request(request, address)

    def stop(self):
        """Drop open connections too, as a stopped process would."""
        self.shutdown()
        for connection in self.connections:
            try:
                connection.shutdown(socket.SHUT_RDWR)
            except OSError:
                pass  # already closed by the other end
        self.server_close()


@pytest.fixture
def start(monkeypatch):
    servers = []

    def start(port=0):
        server = HomeAssistant(port)
        servers.append(server)
        monkeypatch.setattr(client, "URL", f"http://localhost:{server.server_port}/api")
        return server

    monkeypatch.setenv("SERVICE_HOMEASSISTANT_TOKEN", "server-token")
    yield start
    for server in servers:
        server.stop()


# Intent: the page stays connected. The house's DNS server refuses a machine that
# looks names up too often, and one poll of the Lights tab is 24 reads.
def test_repeated_reads_look_up_home_assistant_once(start, monkeypatch):
    start()
    lookups = []
    resolve = socket.getaddrinfo

    def counted(host, *args, **kwargs):
        lookups.append(host)
        return resolve(host, *args, **kwargs)

    monkeypatch.setattr(socket, "getaddrinfo", counted)

    for _ in range(24):
        assert client.get_entity_status("light.office") == {"state": "on"}

    assert lookups == ["localhost"]


# Intent: the page still warns when the home cannot be reached, and recovers.
def test_an_outage_is_reported_and_reads_resume_after_it(start):
    server = start()
    client.get_entity_status("light.office")
    port = server.server_port
    server.stop()

    with pytest.raises(client.HomeAssistantError, match="Home Assistant is not answering"):
        client.get_entity_status("light.office")

    start(port)
    assert client.get_entity_status("light.office") == {"state": "on"}
