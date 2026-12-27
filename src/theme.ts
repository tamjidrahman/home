// Values mirror brand/public/tokens.css, except light `track`, which is derived
// from the card colour. The brand allows one accent hue.
import { useColorScheme, useWindowDimensions } from 'react-native';

const light = {
  bg: '#FFFFFF',
  card: '#FAF7F4',
  track: '#EFE9E3',
  border: '#E4E6EC',
  text: '#14161B',
  muted: '#5B6273',
  primary: '#BB5A3C',
  onPrimary: '#FFFFFF',
  link: '#BB5A3C',
  destructive: '#DC2626',
};

export type Theme = typeof light;

const dark: Theme = {
  bg: '#1A1715',
  card: '#232019',
  track: '#322D28',
  border: '#322D28',
  text: '#F2EEE8',
  muted: '#ABA49B',
  primary: '#BB5A3C',
  onPrimary: '#FFFFFF',
  link: '#C56A4A',
  destructive: '#F87171',
};

export function useTheme(): Theme {
  return useColorScheme() === 'dark' ? dark : light;
}

export const font = {
  regular: 'SpaceGrotesk_400Regular',
  medium: 'SpaceGrotesk_500Medium',
  semibold: 'SpaceGrotesk_600SemiBold',
};

export const GUTTER = 20;
export const RADIUS = 8;

/** Room for the tabs down the side and two columns beside them. */
export const useWide = () => useWindowDimensions().width >= 820;

export function pretty(name: string): string {
  const words = name.replace(/_/g, ' ').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}
