// Dark/light theme: persisted in localStorage, applied as `data-theme` on <html>. See
// docs/ui-style.md section 1 for the token tables (light and dark).

export type Theme = 'light' | 'dark';

const STORAGE_KEY = 'theme';

function isTheme(value: string | null): value is Theme {
  return value === 'light' || value === 'dark';
}

/** Reads the stored preference; defaults to light when absent, invalid, or unreadable. */
export function getStoredTheme(): Theme {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return isTheme(stored) ? stored : 'light';
  } catch {
    return 'light';
  }
}

/** Sets (or clears, for light) the `data-theme` attribute that the CSS dark overrides key off. */
export function applyTheme(theme: Theme): void {
  document.documentElement.setAttribute('data-theme', theme);
}

export function storeTheme(theme: Theme): void {
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // localStorage unavailable (private mode, disabled storage): theme still applies this load.
  }
}

/**
 * Reads and applies the stored theme. Call once, synchronously, before React mounts so the
 * correct theme is in place for the first paint (no flash of the wrong theme).
 */
export function initTheme(): Theme {
  const theme = getStoredTheme();
  applyTheme(theme);
  return theme;
}
