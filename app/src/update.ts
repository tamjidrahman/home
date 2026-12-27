// A phone gets its updates from TestFlight. The web build, which the desktop app
// runs too, uses update.web.ts in place of this file.
export type Update = {
  /** The version running, where it has a number. */
  version: string | null;
  /** Whether there is a newer one. */
  ready: boolean;
  /** What to call it, where it has a number. */
  next: string | null;
  busy: boolean;
  failure: string | null;
};

const NONE: Update = { version: null, ready: false, next: null, busy: false, failure: null };

export const useUpdate = (): Update => NONE;
export const install = async (): Promise<void> => {};
