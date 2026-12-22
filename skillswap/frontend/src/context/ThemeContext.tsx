import React, { createContext, useContext, useLayoutEffect, useState } from 'react';
import favicon from '../assets/favicon.svg?raw';

type Theme = 'light' | 'dark';
export const THEME_PRESETS = [
  {
    id: 'ember',
    name: 'Black & Burnt Orange',
    mode: 'dark',
    swatch: 'linear-gradient(135deg, #c54b0a 0 50%, #080808 50%)',
  },
  {
    id: 'ember-light',
    name: 'Burnt Orange Light',
    mode: 'light',
    swatch: 'linear-gradient(135deg, #b64208 0 50%, #fffaf6 50%)',
  },
  {
    id: 'margalla-mist',
    name: 'Margalla Mist',
    mode: 'light',
    swatch: 'linear-gradient(135deg, #2a8174 0 50%, #f0f7f5 50%)',
  },
  {
    id: 'institutional-blue',
    name: 'Institutional Blue',
    mode: 'light',
    swatch: 'linear-gradient(135deg, #244f87 0 50%, #f2f6fb 50%)',
  },
  {
    id: 'ivory-press',
    name: 'Ivory Press',
    mode: 'light',
    swatch: 'linear-gradient(135deg, #803a3a 0 50%, #faf7f0 50%)',
  },
  {
    id: 'sage-calm',
    name: 'Sage Calm',
    mode: 'light',
    swatch: 'linear-gradient(135deg, #557a57 0 50%, #f4f7f1 50%)',
  },
  {
    id: 'indigo-night',
    name: 'Indigo Night',
    mode: 'dark',
    swatch: 'linear-gradient(135deg, #8e85e8 0 50%, #141327 50%)',
  },
  {
    id: 'graphite',
    name: 'Graphite',
    mode: 'dark',
    swatch: 'linear-gradient(135deg, #e0a33b 0 50%, #191a1d 50%)',
  },
] as const;

export type ThemePresetId = (typeof THEME_PRESETS)[number]['id'];

interface ThemeContextValue {
  theme: Theme;
  palette: ThemePresetId;
  setPalette: (palette: ThemePresetId) => void;
  toggleTheme: () => void;
  setTheme: (t: Theme) => void;
}

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

const STORAGE_KEY = 'skillswap_theme_v3';

function getInitialPalette(): ThemePresetId {
  try {
    const saved = localStorage.getItem(STORAGE_KEY) ?? localStorage.getItem('skillswap_theme_v2');
    // The previous light-mode toggle saved Institutional Blue.
    if (saved === 'institutional-blue' && !localStorage.getItem(STORAGE_KEY)) return 'ember-light';
    return THEME_PRESETS.find((preset) => preset.id === saved)?.id ?? 'ember';
  } catch {
    return 'ember';
  }
}

function updateTabIcon(root: HTMLElement) {
  const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (!link) return;

  // The favicon is a separate SVG document and cannot inherit the page's theme.
  const style = getComputedStyle(root);
  const primary = style.getPropertyValue('--accent-primary').trim();
  const foreground = style.getPropertyValue('--accent-foreground').trim();
  const svg = favicon.replace('<svg ', `<svg style="--accent-primary:${primary};--accent-foreground:${foreground}" `);
  link.href = `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [palette, setPaletteState] = useState<ThemePresetId>(getInitialPalette);
  const selectedPreset = THEME_PRESETS.find((preset) => preset.id === palette)!;
  const theme: Theme = selectedPreset.mode;

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = palette;
    if (selectedPreset.mode === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    updateTabIcon(root);
    try {
      localStorage.setItem(STORAGE_KEY, palette);
    } catch {
      // Ignore storage failures
    }
  }, [palette, selectedPreset.mode]);

  const setPalette = (nextPalette: ThemePresetId) => setPaletteState(nextPalette);
  const toggleTheme = () =>
    setPaletteState((currentPalette) =>
      THEME_PRESETS.find((preset) => preset.id === currentPalette)?.mode === 'dark'
        ? 'ember-light'
        : 'ember'
    );
  const setTheme = (nextTheme: Theme) =>
    setPaletteState(nextTheme === 'dark' ? 'ember' : 'ember-light');

  return (
    <ThemeContext.Provider value={{ theme, palette, setPalette, toggleTheme, setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider');
  return ctx;
}
