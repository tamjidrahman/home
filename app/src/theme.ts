// Soft black, soft white and one yellow: pure ones side by side were too harsh. `accent` means light: a lamp that is on, and on the
// map only ever the vacuum. Everything else that is pressed or picked is `primary`.
import { useColorScheme, useWindowDimensions } from 'react-native';
import { useChoice } from './appearance';

const light = {
  bg: '#FAFAF8',
  card: '#F1F0ED',
  track: '#E3E2DE',
  border: '#E3E2DE',
  text: '#2A2A28',
  muted: '#5F5E5A',
  primary: '#363634',
  onPrimary: '#FAFAF8',
  accent: '#F5CB5C',
  onAccent: '#2A2A28',
  destructive: '#B23A32',
};

export type Theme = typeof light;

// The logo, and marks on a lamp's own colours, are the same in both themes.
export const { text: lightInk, bg: lightPaper, accent: lightAccent } = light;

const dark: Theme = {
  bg: '#1D1D1C',
  card: '#292928',
  track: '#3E3E3C',
  border: '#3E3E3C',
  text: '#ECEBE7',
  muted: '#B0AFAA',
  primary: '#E4E3DE',
  onPrimary: '#1D1D1C',
  accent: '#EEC256',
  onAccent: '#2A2A28',
  destructive: '#F08A80',
};

export function useTheme(): Theme {
  const system = useColorScheme();
  const choice = useChoice();
  return (choice === 'system' ? system : choice) === 'dark' ? dark : light;
}

// From candle to daylight. All are pale enough for dark words, and the coolest is
// a little blue, since plain white would be lost on a light row.
const WARMTH: [number, number[]][] = [
  [2000, [240, 160, 72]],
  [2700, [245, 203, 92]],
  [4000, [247, 230, 176]],
  [5000, [233, 236, 232]],
  [6500, [200, 220, 236]],
];

/** What light of this temperature looks like. */
export function warmthColor(kelvin: number): string {
  const at = Math.min(6500, Math.max(2000, kelvin));
  const i = Math.max(1, WARMTH.findIndex(([k]) => at <= k));
  const [from, a] = WARMTH[i - 1];
  const [to, b] = WARMTH[i];
  const part = (at - from) / (to - from);
  return `rgb(${a.map((v, n) => Math.round(v + (b[n] - v) * part)).join(', ')})`;
}

/** Over the app while a panel is open. */
export const SHADE = 'rgba(20, 20, 19, 0.5)';

export const font = {
  regular: 'AnekLatin_400Regular',
  medium: 'AnekLatin_500Medium',
  semibold: 'AnekLatin_600SemiBold',
  bold: 'AnekLatin_700Bold',
};

export const GUTTER = 20;
export const RADIUS = 14;

/** Room for the tabs down the side and two columns beside them. */
export const useWide = () => useWindowDimensions().width >= 880;

export function pretty(name: string): string {
  const words = name.replace(/_/g, ' ').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}
