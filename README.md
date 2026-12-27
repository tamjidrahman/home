# basha (iOS, Expo)

Phone replacement for home.basha.cloud. Talks straight to Home Assistant with a
long-lived access token, kept in the iOS Keychain. home-api isn't involved: it
sits behind Authentik, which a native client can't sign in to.

## Run it on a phone

```bash
REACT_NATIVE_PACKAGER_HOSTNAME=192.168.50.254 npx expo start
```

Install Expo Go from the App Store and, on the home Wi-Fi, open
`exp://192.168.50.254:8081`. The store's Expo Go runs one SDK only, so if it
says the project is incompatible, upgrade the project's `expo` to match.

## Layout

- `src/config.ts`: which entities the app shows. Mirrors `home/config.toml`.
- `src/api.ts`: reads and commands to Home Assistant.
- `src/home.tsx`: polling every 2 s, and holding a tap's result until the house agrees.
- `src/ui.tsx`: shared controls. `LevelRow` is the light and volume row.
