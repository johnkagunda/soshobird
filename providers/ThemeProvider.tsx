/**
 * ThemeProvider — global dark/light mode toggle.
 * Default: dark. Persisted to AsyncStorage so it survives app restarts.
 */
import React, { createContext, useContext, useEffect, useState } from 'react';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { DARK, LIGHT } from '@/constants/theme';

type ThemeColors = typeof DARK;

type ThemeContextType = {
  isDark: boolean;
  toggle: () => void;
  colors: ThemeColors;
};

const ThemeContext = createContext<ThemeContextType>({
  isDark: true,
  toggle: () => {},
  colors: DARK,
});

export const useTheme = () => useContext(ThemeContext);

const STORAGE_KEY = 'kf_theme';

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [isDark, setIsDark] = useState(false);

  // Load saved preference
  useEffect(() => {
    const load = async () => {
      try {
        if (Platform.OS === 'web' && typeof localStorage !== 'undefined') {
          const saved = localStorage.getItem(STORAGE_KEY);
          if (saved !== null) setIsDark(saved === 'dark');
        // No saved preference → stay on light mode (default)
        } else {
          const saved = await AsyncStorage.getItem(STORAGE_KEY);
          if (saved !== null) setIsDark(saved === 'dark');
        // No saved preference → stay on light mode (default)
        }
      } catch (_) {}
    };
    load();
  }, []);

  const toggle = () => {
    setIsDark(prev => {
      const next = !prev;
      const val = next ? 'dark' : 'light';
      try {
        if (Platform.OS === 'web' && typeof localStorage !== 'undefined') {
          localStorage.setItem(STORAGE_KEY, val);
        } else {
          AsyncStorage.setItem(STORAGE_KEY, val);
        }
      } catch (_) {}
      return next;
    });
  };

  return (
    <ThemeContext.Provider value={{ isDark, toggle, colors: isDark ? DARK : LIGHT }}>
      {children}
    </ThemeContext.Provider>
  );
}
