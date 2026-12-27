#!/usr/bin/env bash
# Builds home.basha.cloud from this code into a checkout of the `home` repo:
#   scripts/export-page.sh ../home
# Commit and push it there to deploy it.
set -euo pipefail
home=$(cd "${1:?which checkout of the home repo?}" && pwd)
test -f "$home/home-ui/server.mjs"
cd "$(dirname "$0")/.."
new=$(mktemp -d)
trap 'rm -rf "$new"' EXIT
# --clear, since Metro may otherwise reuse a build made without the setting.
EXPO_PUBLIC_SERVED_PAGE=1 npx expo export --clear --platform web --output-dir "$new/web"
# Every icon set comes along, and the app draws from two.
find "$new/web/assets" -path '*react-native-vector-icons*' -name '*.ttf' ! -name 'Ionicons.*' ! -name 'MaterialCommunityIcons.*' -delete
grep -rq 'X-Home-Request' "$new/web/_expo"
echo "home-mobile $(git describe --always --dirty)" > "$new/web/version.txt"
rm -rf "$home/home-ui/web"
mv "$new/web" "$home/home-ui/web"
