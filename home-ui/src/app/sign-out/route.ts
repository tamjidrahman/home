// The gateway's own /outpost.goauthentik.io/sign_out crashes on Authentik
// 2025.10 and leaves the person signed in, so Authentik's logout flow is used.
// It ends the Authentik session, for every app behind it.
const FLOW = "https://sso.tamjid.io/if/flow/default-invalidation-flow/";

// Read the address when asked, not when the image is built.
export const dynamic = "force-dynamic";

export function GET() {
  return Response.redirect(process.env.SIGN_OUT_URL ?? FLOW, 302);
}
