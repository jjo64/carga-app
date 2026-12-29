import { useState, useEffect, useCallback } from 'react'
import { supabase } from '@/lib/supabase'
import { useAuth } from './useAuth'
import {
  healthSyncService,
  HealthSyncStatus,
  DailyBiometricRecord,
} from '../services/healthSyncService'
import {
  calculateAdaptiveMetabolism,
  saveAdaptiveSnapshot,
  getSavedAdaptiveSnapshot,
  AdaptiveMetabolismSnapshot,
} from '../services/adaptiveMetabolismService'
import { telemetryService, TelemetryInsightsSummary } from '../services/telemetryService'

export function useAdaptiveIntelligence() {
  const { user, profile } = useAuth()
  const [healthStatus, setHealthStatus] = useState<HealthSyncStatus | null>(null)
  const [metabolism, setMetabolism] = useState<AdaptiveMetabolismSnapshot | null>(null)
  const [restingHrBaseline, setRestingHrBaseline] = useState<number | null>(null)
  const [telemetrySummary, setTelemetrySummary] = useState<TelemetryInsightsSummary | null>(null)
  const [loading, setLoading] = useState(false)

  const refresh = useCallback(async () => {
    setLoading(true)
    try {
      const [cachedMetab, liveHealth] = await Promise.all([
        getSavedAdaptiveSnapshot(),
        healthSyncService.syncAllHealthData(),
      ])
      setHealthStatus(liveHealth)
      if (cachedMetab) setMetabolism(cachedMetab)

      if (!user) {
        const localTel = await telemetryService.getInsightsSummary()
        setTelemetrySummary(localTel)
        return
      }

      const start28 = new Date(Date.now() - 28 * 86400000).toISOString().split('T')[0]

      const [weightsRes, foodsRes, biometricsHistory, telSummary] = await Promise.all([
        supabase
          .from('body_weight')
          .select('date, weight_kg')
          .eq('user_id', user.id)
          .gte('date', start28)
          .order('date', { ascending: true }),
        supabase
          .from('food_logs')
          .select('date, calories')
          .eq('user_id', user.id)
          .gte('date', start28),
        healthSyncService.getBiometricsHistory(user.id, 28),
        telemetryService.getInsightsSummary(user.id),
      ])

      // Agrupar calorías por día
      const foodByDate = new Map<string, number>()
      ;(foodsRes.data || []).forEach((row: any) => {
        if (!row.date) return
        foodByDate.set(row.date, (foodByDate.get(row.date) || 0) + (Number(row.calories) || 0))
      })

      const dailyFoodCalories = Array.from(foodByDate.entries()).map(([date, calories]) => ({
        date,
        calories,
      }))

      const weightHistory = (weightsRes.data || []).map((w: any) => ({
        date: w.date,
        weightKg: Number(w.weight_kg),
      }))

      const watchActiveCaloriesByDay = biometricsHistory
        .filter((b: DailyBiometricRecord) => (b.active_calories_watch || 0) > 0)
        .map((b: DailyBiometricRecord) => ({
          date: b.date,
          calories: Number(b.active_calories_watch),
        }))

      // Calcular baseline de pulso en reposo (últimos 21 días)
      const rhrValues = biometricsHistory
        .map((b) => b.resting_hr)
        .filter((v): v is number => typeof v === 'number' && v > 35 && v < 130)
      if (rhrValues.length > 0) {
        const avgRhr = Math.round(rhrValues.reduce((s, v) => s + v, 0) / rhrValues.length)
        setRestingHrBaseline(avgRhr)
      } else if (liveHealth.syncedMetrics.restingHr) {
        setRestingHrBaseline(liveHealth.syncedMetrics.restingHr)
      }

      const computedMetab = calculateAdaptiveMetabolism({
        profile,
        weightHistory,
        dailyFoodCalories,
        watchActiveCaloriesByDay,
      })

      setMetabolism(computedMetab)
      setTelemetrySummary(telSummary)

      await saveAdaptiveSnapshot(computedMetab)
      await healthSyncService.syncBiometricsToSupabase(user.id, liveHealth, {
        ewmaWeightKg: computedMetab.ewmaWeightKg,
        estimatedRealTdee:
          computedMetab.confidence !== 'learning' ? computedMetab.calibratedTdee : null,
      })
    } catch (err) {
      console.warn('[AdaptiveIntelligence] Error refreshing:', err)
    } finally {
      setLoading(false)
    }
  }, [user, profile])

  useEffect(() => {
    refresh()
  }, [refresh])

  const submitSubjectiveCheckin = useCallback(
    async (energy: number, hunger: number) => {
      if (user) {
        await healthSyncService.saveSubjectiveCheckin(user.id, energy, hunger)
      }
      await telemetryService.trackEvent({
        eventType: 'check_in',
        screenName: 'home',
        featureName: 'daily_subjective_checkin',
        metadata: { energy, hunger },
      })
    },
    [user]
  )

  return {
    healthStatus,
    metabolism,
    restingHrBaseline,
    telemetrySummary,
    loading,
    refresh,
    submitSubjectiveCheckin,
  }
}
