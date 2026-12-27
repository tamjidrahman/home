config driven React UI, fastapi API, CLI for homeassistant

## Signing in

home.basha.cloud needs no sign-in: only the house and the VPN reach it, so anyone
on the wifi can control the home. The browser only talks to the page's own
server, which asks the API. The API lets it in for coming by `api.basha.cloud`,
one of its `HOUSE_NAMES`, with the header `X-Home-Request`, which another website
cannot send. It talks to Home Assistant with its own token.

To ask for a sign-in again, take both `HOUSE_NAMES` out of `home.nomad` and set
`auth = "forward"` on `home-ui`. The page then passes Authentik's signed
assertion to the API, which checks it. That needs the setup below.

The phone app (`home-mobile`) has no page server, so it signs in to Authentik
itself and sends its access token as `Authorization: Bearer`. The API checks
that against Authentik's published keys.

The API refuses everything else, apart from `/health` and Claude's way in below.

A sign-in on the page needs:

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

## Claude

`https://api.tamjid.io/mcp` gives Claude the house as tools
(`homeassistant/mcp_server.py`): three that read the house, the
music queue and Spotify's catalogue, and nine that change lights, music, the
thermostat and the vacuum. Claude can read the doors and has no tool
that moves a lock.

`api.tamjid.io` is on the internet. The API answers only `/mcp` there, and the
page that says where to sign in; every other path is a 404 on that name, and
`/mcp` is a 404 on `api.basha.cloud`. Claude's sign-in opens nothing but `/mcp`.

Claude needs its own Authentik application, slug `home-mcp`, with an
OAuth2/OpenID provider:

- Client type public, client ID `home-mcp`, and a signing key selected.
- Redirect URIs, both strict: `https://claude.ai/api/mcp/auth_callback` for
  claude.ai and the Claude apps, and `http://localhost:33418/callback` for
  Claude Code.
- The `offline_access` scope added, so Claude stays signed in.
- A binding for the one person it is for. With no binding, every Authentik
  account can control the home from the internet.

To shut Claude out, remove `public_hostname` from `home.nomad`, which takes the
name off the internet. Leave `MCP_URL`: it is also what keeps the rest of the API
from answering on that name. Disabling the Authentik application stops new
sign-ins, and a token already issued holds until it expires.

In Claude Code:

```
claude mcp add --scope user --transport http --client-id home-mcp --callback-port 33418 home https://api.tamjid.io/mcp
```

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

## Choosing music

The Music tab searches Spotify through `GET /music/search` (`spotify.py`), and
`POST /speaker/play_spotify` has Home Assistant play the pick on a Sonos speaker, in
place of its queue, or put it next or last in it. Sonos plays it with the Spotify account linked in the Sonos app.

The search needs a Spotify developer app, whose owner needs Premium: put its
`spotify_client_id` and `spotify_client_secret` in Vault at `secret/services/home`.
It signs in as the app alone, so it sees nobody's own playlists. Without them the
search says it isn't set up, and the rest works as before.

`GET /music/queue` is what plays next, from Sonos's own queue. Music started in
Spotify's app, over AirPlay or from the TV bypasses that queue, so it has none here.
`POST /speaker/queue_clear` takes out what plays next and leaves this song playing.

`POST /music/ask` does what someone says about the music in their own words
(`music_ask.py`). Claude Haiku works out what they mean, with the same tools as below
`/mcp`, and of those only the ones for music. Each request sends Anthropic the words and
what the speakers are playing, and costs about a twentieth of a cent. It needs an
`anthropic_api_key` in Vault at `secret/services/home`; without one, asking says it
isn't set up.

It takes the request typed, as `words`, or spoken, as a WAV recording in the body.
`dictation.py` has the house's own `dictation` service turn a recording into words, and
the answer gives them back as `heard`. No recording leaves the house or is kept. That
service's key is `dictation_key` at `secret/services/home`; without it, or while the
service is down, only typing works.

## The vacuum's map

`GET /vacuum/{name}/map` gives the phone app the rooms as outlines, with the dock
and the vacuum. `homeassistant/floorplan.py` makes them from the scan behind the
Dreame integration's own map picture. The integration documents no format for
that scan, so if one of its updates changes it, the map goes and the rest stays.
`map_drawn` in `GET /home` changes when there is a new map to fetch.

## Tests

    poetry install && poetry run pytest
    cd app && npm ci && npm run check
