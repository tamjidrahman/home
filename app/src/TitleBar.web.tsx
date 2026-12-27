import { createElement } from 'react';
import { isDesktop } from './desktop';
import { useTheme } from './theme';

// A Mac draws the window's buttons over the page (titleBarStyle in tauri.conf.json).
// Elsewhere the system keeps its own bar above it.
const shown = isDesktop && navigator.userAgent.includes('Macintosh');

export const TITLE_BAR = shown ? 28 : 0;

/** The strip behind the window's buttons, which the window is dragged by. */
export function TitleBar() {
  const theme = useTheme();
  if (!shown) return null;
  return createElement('div', {
    'data-tauri-drag-region': '',
    style: { height: TITLE_BAR, flexShrink: 0, backgroundColor: theme.bg },
  });
}
