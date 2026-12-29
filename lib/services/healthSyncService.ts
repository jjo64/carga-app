import AsyncStorage from '@react-native-async-storage/async-storage'
import { Platform } from 'react-native'
import { Pedometer } from 'expo-sensors'
import { supabase } from '@/lib/supabase'
import { syncHardwarePedometer, getTodayStepsRecord, calculateStepMetrics } from './stepService'
import { getTodaySleep } from './sleepService'
import { getSavedAdaptiveSnapshot } from './adaptiveMetabolismService'

export interface HealthSyncStatus {
  isAvailable: boolean
  isAuthorized: boolean
  healthConnectConnected: boolean
  providerName: 'Apple Health' | 'Health Connect (Watch)' | 'Sensores de Hardware'
  lastSyncTimestamp: number | null
  syncedMetrics: {
    stepsToday: number
    activeCaloriesBurned: number
    calibratedActiveCalories: number
    totalCaloriesWatch: number
    estimatedDistanceKm: number
    sleepHoursToday: number
    sleepMinutesToday: number
    restingHr: number | null
    avgHr: number | null
    watchCalibrationFactor: number
  }
}

export interface DailyBiometricRecord {
  date: string
  steps: number
  distance_km: number
  active_calories_watch: number
  total_calories_watch: number
  calibrated_active_calories: number | null
  resting_hr: number | null
  avg_hr: number | null
  sleep_minutes: number | null
  readiness_score: number | null
  subjective_energy: number | null
  subjective_hunger: number | null
  ewma_weight_kg: number | null
  estimated_real_tdee: number | null
  watch_calibration_factor: number | null
  source: string
}

const STORAGE_KEY_HEALTH_SYNC = '@carga_health_sync_status_v2'

type HealthConnectModule = typeof import('react-native-health-connect')

function getHealthConnectModule(): HealthConnectModule | null {
  if (Platform.OS !== 'android') return null
  try {
    // Carga segura: evita crash en Web o Expo Go si el módulo nativo no está enlazado
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const mod = require('react-native-health-connect') as HealthConnectModule
    if (mod && typeof mod.initialize === 'function' && typeof mod.readRecords === 'function') {
      return mod
    }
    return null
  } catch {
    return null
  }
}

const HEALTH_CONNECT_READ_PERMISSIONS = [
  { accessType: 'read' as const, recordType: 'Steps' as const },
  { accessType: 'read' as const, recordType: 'Distance' as const },
  { accessType: 'read' as const, recordType: 'ActiveCaloriesBurned' as const },
  { accessType: 'read' as const, recordType: 'TotalCaloriesBurned' as const },
  { accessType: 'read' as const, recordType: 'HeartRate' as const },
  { accessType: 'read' as const, recordType: 'RestingHeartRate' as const },
  { accessType: 'read' as const, recordType: 'SleepSession' as const },
  { accessType: 'read' as const, recordType: 'ExerciseSession' as const },
]

/**
 * Servicio centralizado de Salud y Biometría
 * Lee datos de relojes inteligentes (ej. Nothing Watch / CMF Watch vía Google Health Connect en Android)
 * y mantiene fallback automático con podómetro/sueño local en Expo Go o Web.
 */
export const healthSyncService = {
  async isHealthConnectAvailable(): Promise<boolean> {
    const hc = getHealthConnectModule()
    if (!hc) return false
    try {
      const status = await hc.getSdkStatus()
      return status === hc.SdkAvailabilityStatus.SDK_AVAILABLE
    } catch {
      return false
    }
  },

  async checkAvailability(): Promise<boolean> {
    try {
      const hcAvailable = await this.isHealthConnectAvailable()
      if (hcAvailable) return true
      return await Pedometer.isAvailableAsync()
    } catch {
      return false
    }
  },

  async requestPermissions(): Promise<boolean> {
    let granted = false

    // 1. Intentar permisos de Health Connect en Android (Nothing Watch / Wearables)
    const hc = getHealthConnectModule()
    if (hc) {
      try {
        const status = await hc.getSdkStatus()
        if (status === hc.SdkAvailabilityStatus.SDK_AVAILABLE) {
          const ok = await hc.initialize()
          if (ok) {
            const grantedList = await hc.requestPermission(HEALTH_CONNECT_READ_PERMISSIONS)
            if (grantedList && grantedList.length > 0) {
              granted = true
            }
          }
        }
      } catch (err) {
        console.warn('[HealthConnect] No disponible en este entorno:', err)
      }
    }

    // 2. Fallback / complemento con Podómetro de hardware
    if (!granted) {
      try {
        const isAvailable = await Pedometer.isAvailableAsync()
        if (isAvailable) {
          const { status } = await Pedometer.requestPermissionsAsync()
          granted = status === 'granted'
        }
      } catch (err) {
        console.log('Error requesting pedometer permissions:', err)
      }
    }

    try {
      await AsyncStorage.setItem(
        STORAGE_KEY_HEALTH_SYNC,
        JSON.stringify({ authorized: granted, timestamp: Date.now() })
      )
    } catch {}

    return granted
  },

  /**
   * Sincroniza todos los datos disponibles (Health Connect del Watch -> fallback Podómetro/Sueño local)
   */
  async syncAllHealthData(): Promise<HealthSyncStatus> {
    const isAvailable = await this.checkAvailability()
    const adaptive = await getSavedAdaptiveSnapshot()
    const calibrationFactor = adaptive?.watchCalibrationFactor ?? 1.0

    let isAuthorized = false
    let healthConnectConnected = false
    let stepsToday = 0
    let activeCaloriesWatch = 0
    let totalCaloriesWatch = 0
    let distanceKm = 0
    let sleepMinutes = 0
    let restingHr: number | null = null
    let avgHr: number | null = null

    const now = new Date()
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0)
    const sleepWindowStart = new Date(now.getTime() - 24 * 60 * 60 * 1000)

    // 1. Lectura real desde Google Health Connect (Nothing Watch / Wear OS / Fitbit)
    const hc = getHealthConnectModule()
    if (hc) {
      try {
        const sdkStatus = await hc.getSdkStatus()
        if (sdkStatus === hc.SdkAvailabilityStatus.SDK_AVAILABLE) {
          const initialized = await hc.initialize()
          if (initialized) {
            const grantedList = await hc.getGrantedPermissions()
            if (grantedList && grantedList.length > 0) {
              healthConnectConnected = true
              isAuthorized = true

              const todayFilter = {
                operator: 'between' as const,
                startTime: startOfToday.toISOString(),
                endTime: now.toISOString(),
              }

              const sleepFilter = {
                operator: 'between' as const,
                startTime: sleepWindowStart.toISOString(),
                endTime: now.toISOString(),
              }

              const [stepsRes, distRes, activeCalRes, totalCalRes, hrRes, rhrRes, sleepRes] =
                await Promise.allSettled([
                  hc.readRecords('Steps', { timeRangeFilter: todayFilter }),
                  hc.readRecords('Distance', { timeRangeFilter: todayFilter }),
                  hc.readRecords('ActiveCaloriesBurned', { timeRangeFilter: todayFilter }),
                  hc.readRecords('TotalCaloriesBurned', { timeRangeFilter: todayFilter }),
                  hc.readRecords('HeartRate', { timeRangeFilter: todayFilter }),
                  hc.readRecords('RestingHeartRate', { timeRangeFilter: sleepFilter }),
                  hc.readRecords('SleepSession', { timeRangeFilter: sleepFilter }),
                ])

              if (stepsRes.status === 'fulfilled') {
                stepsToday = stepsRes.value.records.reduce((s, r) => s + (r.count || 0), 0)
              }
              if (distRes.status === 'fulfilled') {
                const meters = distRes.value.records.reduce(
                  (s, r) => s + (r.distance?.inMeters || 0),
                  0
                )
                distanceKm = Number((meters / 1000).toFixed(2))
              }
              if (activeCalRes.status === 'fulfilled') {
                activeCaloriesWatch = Math.round(
                  activeCalRes.value.records.reduce(
                    (s, r) => s + (r.energy?.inKilocalories || 0),
                    0
                  )
                )
              }
              if (totalCalRes.status === 'fulfilled') {
                totalCaloriesWatch = Math.round(
                  totalCalRes.value.records.reduce(
                    (s, r) => s + (r.energy?.inKilocalories || 0),
                    0
                  )
                )
              }
              if (hrRes.status === 'fulfilled') {
                const allSamples = hrRes.value.records.flatMap((r) => r.samples || [])
                if (allSamples.length > 0) {
                  const sum = allSamples.reduce((s, smp) => s + (smp.beatsPerMinute || 0), 0)
                  avgHr = Math.round(sum / allSamples.length)
                }
              }
              if (rhrRes.status === 'fulfilled' && rhrRes.value.records.length > 0) {
                const latestRhr = rhrRes.value.records[rhrRes.value.records.length - 1]
                if (latestRhr.beatsPerMinute > 30 && latestRhr.beatsPerMinute < 140) {
                  restingHr = Math.round(latestRhr.beatsPerMinute)
                }
              }
              if (sleepRes.status === 'fulfilled' && sleepRes.value.records.length > 0) {
                sleepMinutes = Math.round(
                  sleepRes.value.records.reduce((s, r) => {
                    const diffMs =
                      new Date(r.endTime).getTime() - new Date(r.startTime).getTime()
                    return s + Math.max(0, diffMs / 60000)
                  }, 0)
                )
              }
            }
          }
        }
      } catch (err) {
        console.warn('[HealthConnect] Error leyendo registros del reloj:', err)
      }
    }

    // 2. Fallback / complemento con Podómetro y Sueño local
    if (!healthConnectConnected) {
      try {
        const perm = await Pedometer.getPermissionsAsync()
        isAuthorized = perm.granted
      } catch {
        isAuthorized = isAvailable
      }
    }

    const hwSteps = await syncHardwarePedometer()
    const todayStepsRecord = getTodayStepsRecord()
    const resolvedSteps = Math.max(stepsToday, hwSteps || todayStepsRecord.steps || 0)
    const stepMetrics = calculateStepMetrics(resolvedSteps)

    if (distanceKm === 0) distanceKm = stepMetrics.distanceKm
    if (activeCaloriesWatch === 0) activeCaloriesWatch = stepMetrics.caloriesBurned

    const todaySleep = getTodaySleep()
    if (sleepMinutes === 0 && todaySleep) {
      sleepMinutes = todaySleep.durationMinutes
    }

    const sleepHours = Number((sleepMinutes / 60).toFixed(1))
    const calibratedActiveCalories = Math.round(activeCaloriesWatch * calibrationFactor)

    const provider: HealthSyncStatus['providerName'] = healthConnectConnected
      ? 'Health Connect (Watch)'
      : Platform.OS === 'ios'
      ? 'Apple Health'
      : 'Sensores de Hardware'

    const syncStatus: HealthSyncStatus = {
      isAvailable,
      isAuthorized,
      healthConnectConnected,
      providerName: provider,
      lastSyncTimestamp: Date.now(),
      syncedMetrics: {
        stepsToday: resolvedSteps,
        activeCaloriesBurned: activeCaloriesWatch,
        calibratedActiveCalories,
        totalCaloriesWatch,
        estimatedDistanceKm: distanceKm,
        sleepHoursToday: sleepHours,
        sleepMinutesToday: sleepMinutes,
        restingHr,
        avgHr,
        watchCalibrationFactor: calibrationFactor,
      },
    }

    try {
      await AsyncStorage.setItem(
        STORAGE_KEY_HEALTH_SYNC,
        JSON.stringify({
          authorized: isAuthorized,
          timestamp: Date.now(),
          lastStatus: syncStatus,
        })
      )
    } catch {}

    return syncStatus
  },

  async getSavedSyncStatus(): Promise<HealthSyncStatus | null> {
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY_HEALTH_SYNC)
      if (raw) {
        const parsed = JSON.parse(raw)
        return parsed.lastStatus || null
      }
    } catch {}
    return null
  },

  /**
   * Persiste la biometría del día en Supabase `daily_biometrics` para alimentar el motor adaptativo
   */
  async syncBiometricsToSupabase(
    userId: string,
    status: HealthSyncStatus,
    extra?: {
      date?: string
      readinessScore?: number | null
      ewmaWeightKg?: number | null
      estimatedRealTdee?: number | null
      subjectiveEnergy?: number | null
      subjectiveHunger?: number | null
    }
  ): Promise<void> {
    if (!userId) return
    const dateStr = extra?.date || new Date().toISOString().split('T')[0]
    try {
      const payload: Record<string, any> = {
        user_id: userId,
        date: dateStr,
        steps: status.syncedMetrics.stepsToday,
        distance_km: status.syncedMetrics.estimatedDistanceKm,
        active_calories_watch: status.syncedMetrics.activeCaloriesBurned,
        total_calories_watch: status.syncedMetrics.totalCaloriesWatch,
        calibrated_active_calories: status.syncedMetrics.calibratedActiveCalories,
        watch_calibration_factor: status.syncedMetrics.watchCalibrationFactor,
        resting_hr: status.syncedMetrics.restingHr,
        avg_hr: status.syncedMetrics.avgHr,
        sleep_minutes: status.syncedMetrics.sleepMinutesToday || null,
        source: status.healthConnectConnected ? 'health_connect' : 'pedometer',
      }

      if (typeof extra?.readinessScore === 'number') payload.readiness_score = extra.readinessScore
      if (typeof extra?.ewmaWeightKg === 'number') payload.ewma_weight_kg = extra.ewmaWeightKg
      if (typeof extra?.estimatedRealTdee === 'number') payload.estimated_real_tdee = extra.estimatedRealTdee
      if (typeof extra?.subjectiveEnergy === 'number') payload.subjective_energy = extra.subjectiveEnergy
      if (typeof extra?.subjectiveHunger === 'number') payload.subjective_hunger = extra.subjectiveHunger

      await supabase.from('daily_biometrics').upsert(payload, { onConflict: 'user_id,date' })
    } catch (err) {
      console.warn('[Biometrics] Error sincronizando a Supabase:', err)
    }
  },

  async saveSubjectiveCheckin(
    userId: string,
    energy: number,
    hunger: number
  ): Promise<void> {
    if (!userId) return
    const todayStr = new Date().toISOString().split('T')[0]
    try {
      await supabase.from('daily_biometrics').upsert(
        {
          user_id: userId,
          date: todayStr,
          subjective_energy: energy,
          subjective_hunger: hunger,
        },
        { onConflict: 'user_id,date' }
      )
    } catch {}
  },

  async getBiometricsHistory(userId: string, days = 28): Promise<DailyBiometricRecord[]> {
    if (!userId) return []
    try {
      const start = new Date(Date.now() - days * 86400000).toISOString().split('T')[0]
      const { data, error } = await supabase
        .from('daily_biometrics')
        .select('*')
        .eq('user_id', userId)
        .gte('date', start)
        .order('date', { ascending: true })

      if (error || !data) return []
      return data as DailyBiometricRecord[]
    } catch {
      return []
    }
  },
}
