// Black, white and one yellow. `accent` means light: a lamp that is on, and on the
// map only ever the vacuum. Everything else that is pressed or picked is `primary`.
import { useColorScheme, useWindowDimensions } from 'react-native';
import { useChoice } from './appearance';

const light = {
  bg: '#FFFFFF',
  card: '#F3F3F3',
  track: '#E0E0E0',
  border: '#E0E0E0',
  text: '#141414',
  muted: '#5E5E5E',
  primary: '#141414',
  onPrimary: '#FFFFFF',
  accent: '#FFC933',
  onAccent: '#141414',
  destructive: '#C62828',
};

export type Theme = typeof light;

const dark: Theme = {
  bg: '#141414',
  card: '#222222',
  track: '#3B3B3B',
  border: '#3B3B3B',
  text: '#FFFFFF',
  muted: '#B0B0B0',
  primary: '#FFFFFF',
  onPrimary: '#141414',
  accent: '#FFC933',
  onAccent: '#141414',
  destructive: '#F87171',
};

export function useTheme(): Theme {
  const system = useColorScheme();
  const choice = useChoice();
  return (choice === 'system' ? system : choice) === 'dark' ? dark : light;
}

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
