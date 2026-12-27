// Set when this is built as home.basha.cloud (scripts/export-page.sh). There Authentik
// signs the person in before the page loads, and the page's own server speaks to
// home-api for it, so the page holds no token.
export const isPage = process.env.EXPO_PUBLIC_SERVED_PAGE === '1';
