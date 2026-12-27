# basha (iOS, Expo)

Phone replacement for home.basha.cloud. Signs in to Authentik in the browser
(OAuth code flow with PKCE) and talks to home-api with the token that gives. The
tokens are kept in the iOS Keychain; Home Assistant's own token never leaves the
server. The Authentik application it needs is described in `home/README.md`.

## Status (2026-12-26)

- Works on the owner's iPhone in Expo Go, signed in through Authentik.
- home-api's side is live: it accepts the phone's sign-in (`home` commit e53087f).
- TestFlight is set up but nothing has been built yet: the Apple Developer
  enrollment is pending. Once it is approved, the owner runs the command under
  TestFlight below, which asks for their Apple ID and a two-factor code.

Still open:

- Check that the `home-mobile` application in Authentik is bound to the same
  people as the home page. With no binding, every Authentik account gets in.
- The `home` repo's old "Deploy to AWS App Runner" workflow on GitHub still
  runs on each push to `main`. Decide whether to remove it.

Decided:

- On the map, terracotta is only ever the vacuum; rooms stay neutral.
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

## Layout

- `src/auth.ts`: the Authentik sign-in, and renewing it.
- `src/api.ts`: reads and commands to home-api.
- `src/home.tsx`: polling every 2 s, and holding a tap's result until the house agrees.
- `src/FloorPlan.tsx`: the vacuum's map, which is also how rooms are picked.
- `src/ui.tsx`: shared controls. `LevelRow` is the light and volume row.

## Worth knowing

- `src/auth.ts` makes its own token requests because expo-auth-session drops the
  slash that ends the address, and Authentik refuses it without one.
- `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_SSO_URL` and `EXPO_PUBLIC_HOMEASSISTANT_URL`
  point the app at stand-ins, so it can be tried without switching real devices.
- Check a change with `npx tsc --noEmit` and `npx expo-doctor`.
- `home` deploys when `main` is pushed to GitHub. Forgejo's copy syncs every 8
  hours, so trigger a mirror sync there to deploy at once.

## TestFlight

```bash
npx eas-cli@latest build --platform ios --profile production --auto-submit
```

Expo builds it in the cloud and sends it to App Store Connect. Needs a paid Apple
Developer account. The installed app needs no dev server, and signs in through
`basha://sign-in`.
