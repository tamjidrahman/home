// A phone is not a desktop. The web build, which the desktop app runs, uses
// desktop.web.ts in place of this file.
export const isDesktop = false;

export const httpFetch: typeof fetch = (input, init) => fetch(input, init);

export const secrets = {
  get: async (_key: string): Promise<string | null> => null,
  set: async (_key: string, _value: string): Promise<void> => {},
  remove: async (_key: string): Promise<void> => {},
};

export type BrowserAnswer = { code: string; verifier: string };
/** Null when it was called off. */
export const signInWithBrowser = async (_authorize: string): Promise<BrowserAnswer | null> => null;
export const cancelBrowserSignIn = async (): Promise<void> => {};
