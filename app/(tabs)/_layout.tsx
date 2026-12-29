import React, { useEffect, useRef } from 'react'
import { AppState } from 'react-native'
import { Tabs, usePathname } from 'expo-router'
import { Home, Dumbbell, Apple, TrendingUp, User } from 'lucide-react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { typography } from '@/constants/typography'
import { telemetryService } from '@/lib/services/telemetryService'

export default function TabsLayout() {
  const insets = useSafeAreaInsets()
  const bottomPad = Math.max(insets.bottom, 8)
  const pathname = usePathname()
  const lastScreenRef = useRef<{ name: string; enteredAt: number }>({
    name: pathname || '/(tabs)',
    enteredAt: Date.now(),
  })

  useEffect(() => {
    const now = Date.now()
    const prev = lastScreenRef.current
    if (prev.name !== pathname) {
      const durationMs = Math.max(0, now - prev.enteredAt)
      telemetryService
        .trackEvent({
          eventType: 'screen_view',
          screenName: prev.name || 'unknown',
          featureName: 'navigation',
          durationMs,
        })
        .catch(() => {})
      lastScreenRef.current = { name: pathname || '/(tabs)', enteredAt: now }
    }
  }, [pathname])

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background' || state === 'inactive') {
        const curr = lastScreenRef.current
        const durationMs = Math.max(0, Date.now() - curr.enteredAt)
        telemetryService
          .trackEvent({
            eventType: 'screen_view',
            screenName: curr.name || 'unknown',
            featureName: 'navigation',
            durationMs,
          })
          .then(() => telemetryService.flushToSupabase())
          .catch(() => {})
        lastScreenRef.current.enteredAt = Date.now()
      }
    })
    return () => sub.remove()
  }, [])

  return (
    <Tabs
      screenOptions={{
        tabBarStyle: {
          backgroundColor: '#09090B', // Zinc 950
          borderTopColor: '#27272A', // Zinc 800
          borderTopWidth: 1,
          height: 58 + bottomPad,
          paddingBottom: bottomPad,
          paddingTop: 8,
        },
        tabBarActiveTintColor: '#FAFAFA', // Blanco puro
        tabBarInactiveTintColor: '#71717A', // Zinc 500
        tabBarLabelStyle: {
          ...typography.navLabel,
        },
        headerStyle: {
          backgroundColor: '#09090B',
        },
        headerTintColor: '#FAFAFA',
        headerTitleStyle: {
          fontWeight: '700',
          fontSize: 18,
        },
        headerShadowVisible: false,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Inicio',
          headerShown: false,
          tabBarIcon: ({ color, size }) => (
            <Home color={color} size={size - 2} strokeWidth={2} />
          ),
        }}
      />
      <Tabs.Screen
        name="workout"
        options={{
          title: 'Entrenar',
          headerShown: false,
          tabBarIcon: ({ color, size }) => (
            <Dumbbell color={color} size={size - 2} strokeWidth={2} />
          ),
        }}
      />
      <Tabs.Screen
        name="nutrition"
        options={{
          title: 'Nutrición',
          headerShown: false,
          tabBarIcon: ({ color, size }) => (
            <Apple color={color} size={size - 2} strokeWidth={2} />
          ),
        }}
      />
      <Tabs.Screen
        name="progress"
        options={{
          title: 'Progreso',
          headerShown: false,
          tabBarIcon: ({ color, size }) => (
            <TrendingUp color={color} size={size - 2} strokeWidth={2} />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Perfil',
          headerShown: false,
          tabBarIcon: ({ color, size }) => (
            <User color={color} size={size - 2} strokeWidth={2} />
          ),
        }}
      />
    </Tabs>
  )
}
