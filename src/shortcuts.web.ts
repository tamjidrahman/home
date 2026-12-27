import { router, usePathname } from 'expo-router';
import { useEffect } from 'react';

const mac = navigator.userAgent.includes('Macintosh');

/** Command and comma opens Settings, as in any Mac app (Control elsewhere), and Escape closes it. */
export function useShortcuts(signedIn: boolean): void {
  const inSettings = usePathname() === '/settings';
  useEffect(() => {
    if (!signedIn) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === ',' && (mac ? e.metaKey : e.ctrlKey) && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        if (!inSettings) router.push('/settings');
      } else if (e.key === 'Escape' && inSettings) {
        closeSettings();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [signedIn, inSettings]);
}

function closeSettings() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}
