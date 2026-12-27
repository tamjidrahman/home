import { usePathname } from 'expo-router';
import { createElement } from 'react';
import { isDesktop } from './desktop';
import { SHADE, useTheme } from './theme';

// A Mac draws the window's buttons over the page (titleBarStyle in tauri.conf.json).
// Elsewhere the system keeps its own bar above it.
const shown = isDesktop && navigator.userAgent.includes('Macintosh');

export const TITLE_BAR = shown ? 28 : 0;

/** The strip behind the window's buttons, which the window is dragged by. */
export function TitleBar() {
  const theme = useTheme();
  // The strip is outside what Settings covers, so it is dimmed to match.
  const dimmed = usePathname() === '/settings';
  if (!shown) return null;
  return createElement('div', {
    'data-tauri-drag-region': '',
    style: { height: TITLE_BAR, flexShrink: 0, backgroundColor: theme.bg, backgroundImage: dimmed ? `linear-gradient(${SHADE}, ${SHADE})` : 'none' },
  });
}
