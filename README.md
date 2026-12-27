# basha (iOS, Expo)

Phone replacement for home.basha.cloud. Signs in to Authentik in the browser
(OAuth code flow with PKCE) and talks to home-api with the token that gives. The
tokens are kept in the iOS Keychain; Home Assistant's own token never leaves the
server. The Authentik application it needs is described in `home/README.md`.

## Run it on a phone

```bash
REACT_NATIVE_PACKAGER_HOSTNAME=192.168.50.254 npx expo start
```

Install Expo Go from the App Store and, on the home Wi-Fi, open
`exp://192.168.50.254:8081`. The store's Expo Go runs one SDK only, so if it
says the project is incompatible, upgrade the project's `expo` to match.

Sign-in returns to that exact address, so a different host or port has to be
added to the Authentik provider first.

## Layout

- `src/auth.ts`: the Authentik sign-in, and renewing it.
- `src/api.ts`: reads and commands to home-api.
- `src/home.tsx`: polling every 2 s, and holding a tap's result until the house agrees.
- `src/ui.tsx`: shared controls. `LevelRow` is the light and volume row.

## TestFlight

```bash
npx eas-cli@latest build --platform ios --profile production --auto-submit
```

Expo builds it in the cloud and sends it to App Store Connect. Needs a paid Apple
Developer account. The installed app needs no dev server, and signs in through
`basha://sign-in`.
