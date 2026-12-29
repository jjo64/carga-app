import React, { createContext, useContext, useState, useEffect } from 'react'
import AsyncStorage from '@react-native-async-storage/async-storage'

export type ThemeMode = 'dark' | 'light'

export interface ThemeColors {
  background: string
  card: string
  cardSubtle: string
  border: string
  text: string
  textSecondary: string
  textMuted: string
  primary: string
  primaryLight: string
  secondary: string
  accent: string
  surface: string
}

export const darkColors: ThemeColors = {
  background: '#09090B',
  card: '#18181B',
  cardSubtle: '#27272A',
  border: '#27272A',
  text: '#FAFAFA',
  textSecondary: '#A1A1AA',
  textMuted: '#71717A',
  primary: '#38BDF8',
  primaryLight: 'rgba(56, 189, 248, 0.12)',
  secondary: '#A78BFA',
  accent: '#10B981',
  surface: '#121215',
}

export const lightColors: ThemeColors = darkColors

interface ThemeContextType {
  mode: ThemeMode
  isDark: boolean
  colors: ThemeColors
  setMode: (mode: ThemeMode) => void
  toggleTheme: () => void
}

const THEME_STORAGE_KEY = '@fitness_ia_theme_mode'

const ThemeContext = createContext<ThemeContextType>({
  mode: 'dark',
  isDark: true,
  colors: darkColors,
  setMode: () => {},
  toggleTheme: () => {},
})

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [mode] = useState<ThemeMode>('dark')

  useEffect(() => {
    AsyncStorage.setItem(THEME_STORAGE_KEY, 'dark').catch(() => {})
  }, [])

  const setMode = async () => {
    try {
      await AsyncStorage.setItem(THEME_STORAGE_KEY, 'dark')
    } catch {}
  }

  const toggleTheme = () => {}

  const colors = darkColors
  const isDark = mode === 'dark'

  return (
    <ThemeContext.Provider value={{ mode, isDark, colors, setMode, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  )
}

export function useTheme() {
  return useContext(ThemeContext)
}
