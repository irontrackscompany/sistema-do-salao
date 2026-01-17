'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

const STORAGE_KEY = 'salao:theme';
const THEME_DARK = 'dark';
const THEME_LIGHT = 'light';

const ThemeContext = createContext(null);

const getSystemTheme = () => {
  try {
    const isDark = window?.matchMedia?.('(prefers-color-scheme: dark)')?.matches;
    return isDark ? THEME_DARK : THEME_LIGHT;
  } catch {
    return THEME_DARK;
  }
};

const normalizeTheme = (value) => {
  const raw = String(value ?? '').toLowerCase();
  if (raw === THEME_LIGHT) return THEME_LIGHT;
  if (raw === THEME_DARK) return THEME_DARK;
  return null;
};

const applyThemeToDom = (theme) => {
  try {
    const root = document?.documentElement;
    if (!root) return;

    root.dataset.theme = theme;
    root.style.colorScheme = theme;

    const metaThemeColor = document?.querySelector?.('meta[name="theme-color"]');
    if (metaThemeColor) {
      metaThemeColor.setAttribute('content', theme === THEME_LIGHT ? '#fafafa' : '#09090b');
    }
  } catch {
    return;
  }
};

export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(THEME_DARK);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const stored = normalizeTheme(window?.localStorage?.getItem?.(STORAGE_KEY));
    const initial = stored ?? getSystemTheme();
    setTheme(initial);
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!mounted) return;
    applyThemeToDom(theme);
    try {
      window?.localStorage?.setItem?.(STORAGE_KEY, theme);
    } catch {
      return;
    }
  }, [mounted, theme]);

  const setDark = useCallback(() => setTheme(THEME_DARK), []);
  const setLight = useCallback(() => setTheme(THEME_LIGHT), []);
  const toggleTheme = useCallback(() => {
    setTheme((current) => (current === THEME_DARK ? THEME_LIGHT : THEME_DARK));
  }, []);

  const value = useMemo(
    () => ({
      theme,
      isDark: theme === THEME_DARK,
      isLight: theme === THEME_LIGHT,
      setDark,
      setLight,
      toggleTheme,
      mounted,
    }),
    [mounted, setDark, setLight, theme, toggleTheme]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  return ctx ?? {
    theme: THEME_DARK,
    isDark: true,
    isLight: false,
    setDark: () => {},
    setLight: () => {},
    toggleTheme: () => {},
    mounted: false,
  };
}

