config driven React UI, fastapi API, CLI for homeassistant

## Signing in

home.basha.cloud asks for an Authentik sign-in. The browser only talks to the
page's own server, which passes Authentik's signed assertion to the API. The
API checks it and talks to Home Assistant with its own token, so no browser
holds one. A caller that sends its own Home Assistant token as a Bearer token
to the API is still served with that token.

The deploy needs:

- In Authentik, a proxy provider in "forward auth (single application)" mode
  for `https://home.basha.cloud`, its application, and that application added
  to the embedded outpost.
- In Vault at `secret/services/home`: `homeassistant_url`, `service_token`,
  and the provider's `authentik_client_id` and `authentik_client_secret`.

Without the last two the API accepts no sign-in.

## Tests

    poetry install && poetry run pytest
    cd home-ui && npm ci && npm test
