import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyTheme, getStoredTheme, initTheme, storeTheme } from './theme';

// No DOM test environment is configured for apps/web (see other tests: pure logic only), so this
// stubs the minimal `localStorage` and `document.documentElement` surface theme.ts touches.
function makeLocalStorage(): Storage {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
    removeItem: (key: string) => data.delete(key),
    clear: () => data.clear(),
    get length() {
      return data.size;
    },
    key: (index: number) => Array.from(data.keys())[index] ?? null,
  };
}

function makeDocument() {
  const attrs = new Map<string, string>();
  return {
    documentElement: {
      setAttribute: (name: string, value: string) => attrs.set(name, value),
      getAttribute: (name: string) => attrs.get(name) ?? null,
      removeAttribute: (name: string) => attrs.delete(name),
    },
  };
}

describe('theme', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', makeLocalStorage());
    vi.stubGlobal('document', makeDocument());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('defaults to light when nothing is stored', () => {
    expect(getStoredTheme()).toBe('light');
  });

  it('defaults to light for an invalid stored value', () => {
    localStorage.setItem('theme', 'blue');
    expect(getStoredTheme()).toBe('light');
  });

  it('reads back a stored theme', () => {
    localStorage.setItem('theme', 'dark');
    expect(getStoredTheme()).toBe('dark');
  });

  it('storeTheme persists under the "theme" key', () => {
    storeTheme('dark');
    expect(localStorage.getItem('theme')).toBe('dark');
  });

  it('applyTheme sets data-theme on <html>', () => {
    applyTheme('dark');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    applyTheme('light');
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
  });

  it('initTheme reads storage and applies it in one step', () => {
    localStorage.setItem('theme', 'dark');
    expect(initTheme()).toBe('dark');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
  });

  it('getStoredTheme falls back to light if localStorage throws', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('blocked');
      },
    });
    expect(getStoredTheme()).toBe('light');
  });
});
