# basha (iOS and desktop)

The house on a phone and a desktop, from one Expo codebase. The desktop app is a
Rust shell (Tauri, in `src-tauri/`) around the same screens, and home.basha.cloud
is the same code built as a page.

Signs in to Authentik in the browser
(OAuth code flow with PKCE) and talks to home-api with the token that gives. The
tokens are kept in the Keychain (the keyring on Linux); Home Assistant's own token never leaves the
server. The Authentik application it needs is described in the README above this folder.

## Status (2026-12-26)

- Works on the owner's iPhone in Expo Go, signed in through Authentik.
- home-api's side is live: it accepts the phone's sign-in (`home` commit e53087f).
- TestFlight is set up but nothing has been built yet: the Apple Developer
  enrollment is pending. Once it is approved, the owner runs the command under
  TestFlight below, which asks for their Apple ID and a two-factor code.

- The desktop app runs on the owner's Mac, signed in and reading the real house. On
  Linux it is tested against a stand-in house.
- Color temperature and Adaptive Lighting are tested against a stand-in house only.

Still open:

- Check that the `home-mobile` application in Authentik is bound to the same
  people as the home page. With no binding, every Authentik account gets in.

Decided:

- Yellow means light: a lamp that is on. One whose warmth is known is drawn in the colour of
  its own light, from amber to a pale blue. On the map it is only ever the vacuum; rooms stay
  neutral. Anything pressed or picked is black or white.
- The black and white are soft, since pure ones beside the yellow were too harsh. The app
  icons keep the stronger ones.
- The logo is always black and yellow on white, so white never touches the yellow.
- Auto is each room's own automation. Adaptive Lighting is one setting for the whole house,
  and sleep mode is part of it. The pills above the lights act on all of them at once.
- The app shows the back door lock but can't lock or unlock it.
- No server on the cluster for now; TestFlight replaces the dev server.

## Run it on a phone

```bash
REACT_NATIVE_PACKAGER_HOSTNAME=192.168.50.254 npx expo start
```

Install Expo Go from the App Store and, on the home Wi-Fi, open
`exp://192.168.50.254:8081`. The store's Expo Go runs one SDK only, so if it
says the project is incompatible, upgrade the project's `expo` to match.

Type `exp`, not `http`: over plain http the browser preview opens, and it can't
sign in. Expo Go and this machine must be signed in to the same Expo account
(`npx expo login --no-browser`, then restart the server).

Sign-in returns to that exact address, so a different host or port has to be
added to the Authentik provider first.

## Run it on a desktop

```bash
npm ci
npm run desktop         # reloads as you edit
npm run desktop:build   # on a Mac, leaves basha.app and a .dmg in src-tauri/target/release/bundle
```

A Mac needs Node, Rust (`rustup`) and `xcode-select --install`. On NixOS, run them
inside `nix develop`; `nix build` makes the installable package.

## home.basha.cloud

Built from this folder by `Dockerfile` on each deploy, which also runs `npm run check`.
Authentik signs people in before the page loads, and `server/server.mjs` speaks to
home-api for it, so the page holds no token.

## Updates

```bash
gh workflow run mac.yml -R tamjidrahman/home
```

That publishes `main` as a new Mac version, a GitHub release numbered 1.0.N
(`.github/workflows/mac.yml`). A push alone deploys only the page. An installed app looks there when it opens
and every 6 hours, and offers it in Settings. home.basha.cloud offers to reload when it
has been deployed anew. A phone will get its updates from TestFlight.

The app installs only what is signed with the owner's key, `~/.tauri/basha.key`, which
GitHub has as two secrets. Without that key and its password no installed app can be
updated, only installed again. A `npm run desktop:build` on a Mac calls itself 1.0.0.

## Layout

- `src/auth.ts`: the Authentik sign-in, and renewing it.
- `src/api.ts`: reads and commands to home-api.
- `src/home.tsx`: polling every 2 s, and holding a tap's result until the house agrees.
- `src/MusicSearch.tsx`: finding something on Spotify, to play or queue on one group of speakers.
- `src/MusicAsk.tsx`: asking for music, typed or out loud. `src/recorder.ts` records on an
  iPhone and `src/recorder.web.ts` on the page and the desktop; an Android phone can only type.
- `src/UpNext.tsx`: that group's queue.
- `src/FloorPlan.tsx`: the vacuum's map, which is also how rooms are picked.
- `src/desktop.web.ts`: what the page asks of the Rust shell; `desktop.ts` is its
  stand-in on a phone.
- `src/update.web.ts` and `src-tauri/src/update.rs`: looking for a newer version, and moving to it.
- `src/page.ts`: whether this is home.basha.cloud.
- `src/shortcuts.web.ts`: Command and comma (Control elsewhere) for Settings, Escape to close it.
- `src-tauri/src/`: `sign_in.rs` signs in through the browser, `secrets.rs` keeps the tokens.
- `src/appearance.ts`: the light, dark or system theme chosen in Settings.
- `src/theme.ts`: the colours and type (Anek Latin). `src/Logo.tsx`: the logo, which is the
  Bangla letter ব (for বাসা, home) with a roof for its top bar.
- `src/ui.tsx`: shared controls. `LevelRow` is the light and volume row, `WarmthRow` the colour
  temperature one. A light is a line on the Lights tab that opens into a card holding both.

## Worth knowing

- `src/auth.ts` makes its own token requests because expo-auth-session drops the
  slash that ends the address, and Authentik refuses it without one.
- `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_SSO_URL` and `EXPO_PUBLIC_HOMEASSISTANT_URL`
  point the app at stand-ins, so it can be tried without switching real devices.
- The desktop app sends its requests from Rust, so home-api needs no CORS rules. A new
  address must be added to `src-tauri/capabilities/default.json`.
- `asyncRoutes` is off in `app.json`: once a sign-in ends, Authentik would refuse the
  file holding the sign-in screen, and the page would go blank.
- `assets/logo.svg` is the source of the icons. `src-tauri/icons/` comes from `npx tauri icon`,
  given the logo on a rounded white tile.
- Check a change with `npm run check`, `npx expo-doctor`, and `cargo test` in `src-tauri`.
- Push to Forgejo (`ssh://forgejo@git.basha.cloud:22/tamjid/home.git`), which deploys the API
  and the page, and copies `main` to GitHub (`.forgejo/workflows/github.yml`). Don't push to
  GitHub: the copy would then fail.

## TestFlight

```bash
npx eas-cli@latest build --platform ios --profile production --auto-submit
```

Expo builds it in the cloud and sends it to App Store Connect. Needs a paid Apple
Developer account. The installed app needs no dev server, and signs in through
`basha://sign-in`.
