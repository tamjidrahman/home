import { makeRedirectUri } from 'expo-auth-session';
import { httpFetch, isDesktop } from './desktop';
import { isPage } from './page';
import { getItem, removeItem, setItem } from './storage';

const SSO = process.env.EXPO_PUBLIC_SSO_URL ?? 'https://sso.tamjid.io/application/o';
export const discovery = { authorizationEndpoint: `${SSO}/authorize/` };
const TIMEOUT_MS = 8000;

const clientId = 'home-mobile';
// Each exact address must be listed on the Authentik provider.
// The desktop app listens on its own computer, so its address is always the same.
const redirectUri = isDesktop ? 'http://127.0.0.1:47615/sign-in' : makeRedirectUri({ scheme: 'basha', path: 'sign-in' });
// offline_access is what makes Authentik give out a refresh token.
export const authRequest = { clientId, redirectUri, scopes: ['openid', 'profile', 'offline_access'] };

/** Where the desktop app sends the browser; Rust adds the parts that are new each time. */
export const authorizeUrl = `${discovery.authorizationEndpoint}?${new URLSearchParams({
  client_id: clientId,
  redirect_uri: redirectUri,
  response_type: 'code',
  scope: authRequest.scopes.join(' '),
})}`;

const ACCESS_KEY = 'home.access';
const REFRESH_KEY = 'home.refresh';
const EXPIRES_KEY = 'home.expires';
// Renewed a little early, so a token never runs out on its way to the house.
const EARLY_MS = 60_000;

type Tokens = { access: string; refresh: string | null; expires: number };

/** The sign-in is over, and only signing in again will help. */
export class SignedOutError extends Error {
  constructor() {
    super('Your sign-in has ended. Sign in again.');
  }
}

let tokens: Tokens | null = null;
let renewal: Promise<string> | null = null;

type Grant = { access_token?: string; refresh_token?: string; expires_in?: number; error?: string };

// Not expo-auth-session's own requests: those drop the slash that ends these
// addresses, and Authentik answers nothing without it.
async function post(endpoint: 'token' | 'revoke', body: Record<string, string>): Promise<Grant> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await httpFetch(`${SSO}/${endpoint}/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: new URLSearchParams({ client_id: clientId, ...body }).toString(),
      signal: controller.signal,
    });
    return await response.json();
  } catch {
    throw new Error("Can't reach the sign-in server.");
  } finally {
    clearTimeout(timer);
  }
}

async function keep(grant: Grant, previousRefresh: string | null = null): Promise<Tokens> {
  if (!grant.access_token) throw new Error("The sign-in server didn't answer properly. Try again.");
  const next = {
    access: grant.access_token,
    refresh: grant.refresh_token ?? previousRefresh,
    expires: Date.now() + (grant.expires_in ?? 300) * 1000,
  };
  tokens = next;
  await Promise.all([
    setItem(ACCESS_KEY, next.access),
    next.refresh ? setItem(REFRESH_KEY, next.refresh) : removeItem(REFRESH_KEY),
    setItem(EXPIRES_KEY, String(next.expires)),
  ]);
  return next;
}

async function forget(): Promise<void> {
  tokens = null;
  await Promise.all([ACCESS_KEY, REFRESH_KEY, EXPIRES_KEY].map(removeItem));
}

export async function restore(): Promise<boolean> {
  if (isPage) return true;
  // Earlier versions kept a Home Assistant token on the phone.
  await Promise.all(['home.token', 'home.server'].map(removeItem));
  const [access, refresh, expires] = await Promise.all([ACCESS_KEY, REFRESH_KEY, EXPIRES_KEY].map(getItem));
  tokens = access ? { access, refresh, expires: Number(expires) } : null;
  return tokens !== null;
}

export async function redeem(code: string, codeVerifier: string): Promise<void> {
  await keep(await post('token', { grant_type: 'authorization_code', code, redirect_uri: redirectUri, code_verifier: codeVerifier }));
}

async function renew(): Promise<string> {
  const refreshToken = tokens?.refresh;
  if (!refreshToken) throw new SignedOutError();
  const grant = await post('token', { grant_type: 'refresh_token', refresh_token: refreshToken });
  if (grant.error === 'invalid_grant') throw new SignedOutError();
  return (await keep(grant, refreshToken)).access;
}

/** A token that still holds. Authentik replaces the refresh token each time, so only one renewal runs at once. */
export async function accessToken(refused?: string): Promise<string> {
  if (!tokens) throw new SignedOutError();
  if (tokens.access !== refused && Date.now() < tokens.expires - EARLY_MS) return tokens.access;
  renewal ??= renew().finally(() => {
    renewal = null;
  });
  return renewal;
}

/** Who is signed in, by the name Authentik has for them. */
export async function fetchAccount(): Promise<string | null> {
  if (isPage) {
    const response = await fetch('/whoami', { redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!response.ok) throw new Error("The page didn't say who is signed in.");
    return (await response.json()).name;
  }
  const token = await accessToken();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await httpFetch(`${SSO}/userinfo/`, { headers: { Authorization: `Bearer ${token}` }, signal: controller.signal });
    if (!response.ok) throw new Error("The sign-in server didn't say who is signed in.");
    const { name, preferred_username: username } = await response.json();
    return name || username || null;
  } finally {
    clearTimeout(timer);
  }
}

export async function endSession(): Promise<void> {
  const refresh = tokens?.refresh;
  await forget();
  // The phone is signed out either way; this also stops the token working elsewhere.
  if (refresh) await post('revoke', { token: refresh }).catch(() => {});
}
