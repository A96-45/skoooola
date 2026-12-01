import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useContext, useEffect, useState } from 'react';

export type AppThemeId = 'midnight_neon' | 'obsidian_indigo' | 'clean_light';

export interface AppThemeColors {
  id: AppThemeId;
  name: string;
  isDark: boolean;
  bg: string;
  card: string;
  surface: string;
  border: string;
  accent: string;
  accentText: string;
  text: string;
  subtext: string;
  muted: string;
  navBg: string;
}

export const APP_THEMES: Record<AppThemeId, AppThemeColors> = {
  midnight_neon: {
    id: 'midnight_neon',
    name: 'Midnight Neon',
    isDark: true,
    bg: '#000000',
    card: '#0c0c0c',
    surface: '#18181b',
    border: '#23232a',
    accent: '#00ffd0',
    accentText: '#000000',
    text: '#ffffff',
    subtext: '#9ca3af',
    muted: '#71717a',
    navBg: '#18181b',
  },
  obsidian_indigo: {
    id: 'obsidian_indigo',
    name: 'Obsidian Indigo',
    isDark: true,
    bg: '#050816',
    card: '#0f172a',
    surface: '#1e293b',
    border: '#334155',
    accent: '#818cf8',
    accentText: '#ffffff',
    text: '#f8fafc',
    subtext: '#cbd5e1',
    muted: '#64748b',
    navBg: '#0f172a',
  },
  clean_light: {
    id: 'clean_light',
    name: 'Clean Light',
    isDark: false,
    bg: '#f4f4f5',
    card: '#ffffff',
    surface: '#e4e4e7',
    border: '#d4d4d8',
    accent: '#0d9488',
    accentText: '#ffffff',
    text: '#09090b',
    subtext: '#52525b',
    muted: '#71717a',
    navBg: '#ffffff',
  },
};

export interface AppSettings {
  themeId: AppThemeId;
  notifications: boolean;
  quietHours: boolean;
  emailUpdates: boolean;
  showContact: boolean;
  autoSync: boolean;
}

const DEFAULT_SETTINGS: AppSettings = {
  themeId: 'midnight_neon',
  notifications: true,
  quietHours: false,
  emailUpdates: true,
  showContact: true,
  autoSync: true,
};

const STORAGE_KEY = 'skola_app_settings_v1';

interface ThemeContextValue {
  theme: AppThemeColors;
  settings: AppSettings;
  setThemeId: (id: AppThemeId) => void;
  updateSetting: <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: APP_THEMES.midnight_neon,
  settings: DEFAULT_SETTINGS,
  setThemeId: () => {},
  updateSetting: () => {},
});

export function AppThemeProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY).then((raw) => {
      if (!raw) return;
      try {
        const parsed = JSON.parse(raw);
        setSettings((prev) => ({ ...prev, ...parsed }));
      } catch {
        // ignore invalid stored JSON
      }
    });
  }, []);

  const persist = (next: AppSettings) => {
    setSettings(next);
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => {});
  };

  const setThemeId = (themeId: AppThemeId) => {
    persist({ ...settings, themeId });
  };

  const updateSetting = <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => {
    persist({ ...settings, [key]: value });
  };

  return (
    <ThemeContext.Provider
      value={{
        theme: APP_THEMES.midnight_neon,
        settings: { ...settings, themeId: 'midnight_neon' },
        setThemeId,
        updateSetting,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useAppTheme() {
  return useContext(ThemeContext);
}
