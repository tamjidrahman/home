config driven React UI, fastapi API, CLI for homeassistant

## Signing in

home.basha.cloud asks for an Authentik sign-in. The browser only talks to the
page's own server, which passes Authentik's signed assertion to the API. The
API checks it and talks to Home Assistant with its own token, so no browser
holds one. Sign out ends the Authentik session itself, so it signs out of the
other apps behind it too.

The API refuses every request without a valid signed assertion, apart from
`/health`, so it stays shut even when the proxy in front of it asks for no
sign-in.

The deploy needs:

- In Authentik, a proxy provider in "forward auth (single application)" mode
  for `https://home.basha.cloud`, its application, and that application added
  to the embedded outpost. Set its access token validity, which is how long a
  sign-in lasts; a provider created through the API defaults to one hour.
- On that application, a binding for the people or group allowed in. With no
  binding, every Authentik account can control the home.
- In Vault at `secret/services/home`: `service_token`, and the provider's
  `authentik_client_id` and `authentik_client_secret`.

Without the last two the API accepts no sign-in.

Home Assistant's address is set in `home.nomad`. Keep it `https://`: an
`http://` request is redirected and its connection closed, so the API looks the
name up on every read.

## The page

The page reads every device with one request, `GET /home`, which the API answers
from one Home Assistant read. It asks every 2 seconds while it is on screen. It
can be added to a phone's home screen. It keeps no copy of what the devices
said, so it needs the house to answer. When its latest answer is no longer
fresh, a door with a lock reads "Last read:" and drops the closed padlock.

## Tests

    poetry install && poetry run pytest
    cd home-ui && npm ci && npm test
