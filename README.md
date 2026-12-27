config driven React UI, fastapi API, CLI for homeassistant

## Signing in

home.basha.cloud asks for an Authentik sign-in. The browser only talks to the
page's own server, which passes Authentik's signed assertion to the API. The
API checks it and talks to Home Assistant with its own token, so no browser
holds one. Sign out ends the Authentik session itself, so it signs out of the
other apps behind it too.

The phone app (`home-mobile`) has no page server, so it signs in to Authentik
itself and sends its access token as `Authorization: Bearer`. The API checks
that against Authentik's published keys.

The API refuses every request without one of the two, apart from `/health`, so it stays shut even when the proxy in front of it asks for no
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

Without the last two the API accepts no sign-in from the page.

The phone app needs its own Authentik application, slug `home-mobile`, with an
OAuth2/OpenID provider:

- Client type public, client ID `home-mobile`, and a signing key selected: with
  none, Authentik signs in a way the API refuses.
- Redirect URIs, both strict: `basha://sign-in` for an installed build and
  `exp://192.168.50.254:8081/--/sign-in` for Expo Go.
- The `offline_access` scope added, so the phone stays signed in.
- The same people or group bound to it as to the page's application. With no
  binding, every Authentik account can control the home.

Home Assistant's address is set in `home.nomad`. Keep it `https://`: an
`http://` request is redirected and its connection closed, so the API looks the
name up on every read.

## Deploying

Push `main` to Forgejo (`ssh://forgejo@git.basha.cloud:22/tamjid/home.git`). It deploys
the API and the page, and copies `main` to GitHub with the `GH_DEPLOY_KEY` secret. Don't
push to GitHub. The Mac app is released by hand; see `app/README.md`.

A deploy starts the new version beside the old one and stops the old one once the new one
is healthy, so both names stay up. A version that never gets healthy leaves the old one
running. That needs atlas's Caddy template to accept two copies of a service
(`basha_infra`, `template/hosts/atlas.nix`).

## The page

The page is the app in `app/`, which is also the iPhone and desktop app.
`app/server/server.mjs` serves it and passes its requests to the API.

The page reads every device with one request, `GET /home`, which the API answers
from one Home Assistant read. It asks every 2 seconds while it is on screen. It
can be added to a phone's home screen. It keeps no copy of what the devices
said, so it needs the house to answer. When its latest answer is no longer
fresh, a door with a lock reads "Last read:" and drops the closed padlock.

## The vacuum's map

`GET /vacuum/{name}/map` gives the phone app the rooms as outlines, with the dock
and the vacuum. `homeassistant/floorplan.py` makes them from the scan behind the
Dreame integration's own map picture. The integration documents no format for
that scan, so if one of its updates changes it, the map goes and the rest stays.
`map_drawn` in `GET /home` changes when there is a new map to fetch.

## Tests

    poetry install && poetry run pytest
    cd app && npm ci && npm run check
