// A phone gets its updates from TestFlight. The web build, which the desktop app
// runs too, uses update.web.ts in place of this file.
import Constants from 'expo-constants';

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

// TestFlight builds share a version and differ by build number. Expo Go has no build number of ours.
const build = Constants.platform?.ios?.buildNumber;
const version = Constants.expoConfig?.version;
const detail = __DEV__ ? 'development' : build;

const CURRENT: Update = { version: version ? `${version}${detail ? ` (${detail})` : ''}` : null, ready: false, next: null, busy: false, failure: null };

export const useUpdate = (): Update => CURRENT;
export const install = async (): Promise<void> => {};
