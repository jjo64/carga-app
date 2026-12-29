import AsyncStorage from '@react-native-async-storage/async-storage'
import { Profile } from '@/types'
import { calculateAge, calculateBMR, calculateTDEE } from '@/lib/utils/calories'

const ADAPTIVE_METABOLISM_STORAGE_KEY = '@carga_adaptive_metabolism_v1'
const KCAL_PER_KG_TISSUE = 7700

export interface EwmaWeightPoint {
  date: string
  rawWeightKg: number
  ewmaWeightKg: number
}

export interface AdaptiveMetabolismSnapshot {
  theoreticalTdee: number
  calibratedTdee: number
  bmr: number
  watchCalibrationFactor: number // 0.55 - 1.15 (corrige sobreestimación típica de smartwatches)
  ewmaWeightKg: number | null
  weeklyWeightTrendKg: number | null // positivo = subiendo, negativo = bajando
  avgDailyIntakeKcal: number | null
  loggedDaysUsed: number
  weightDaysUsed: number
  confidence: 'learning' | 'medium' | 'high'
  progressToNextCalibrationPct: number
  insightMessage: string
  updatedAt: number
}

/**
 * Suavizado EWMA (Exponentially Weighted Moving Average) de peso corporal.
 * Elimina ruido diario por agua/sodio/glucógeno y ajusta alpha según días entre pesajes.
 */
export function computeEwmaWeightSeries(
  points: Array<{ date: string; weightKg: number }>,
  baseAlpha = 0.25
): {
  series: EwmaWeightPoint[]
  latestEwmaKg: number | null
  weeklyTrendKg: number | null
} {
  const clean = [...points]
    .filter((p) => p.date && p.weightKg > 25 && p.weightKg < 300)
    .sort((a, b) => a.date.localeCompare(b.date))

  if (clean.length === 0) {
    return { series: [], latestEwmaKg: null, weeklyTrendKg: null }
  }

  // Deduplicar fechas quedándonos con el último registro de cada día
  const byDate = new Map<string, number>()
  clean.forEach((p) => byDate.set(p.date, p.weightKg))
  const unique = Array.from(byDate.entries()).map(([date, weightKg]) => ({ date, weightKg }))

  const series: EwmaWeightPoint[] = []
  let prevEwma = unique[0].weightKg
  let prevTime = new Date(unique[0].date).getTime()

  unique.forEach((pt, idx) => {
    const currTime = new Date(pt.date).getTime()
    const daysGap = idx === 0 ? 1 : Math.max(1, Math.round((currTime - prevTime) / 86400000))
    const effectiveAlpha = idx === 0 ? 1 : 1 - Math.pow(1 - baseAlpha, Math.min(5, daysGap))
    const ewma = prevEwma + effectiveAlpha * (pt.weightKg - prevEwma)
    series.push({
      date: pt.date,
      rawWeightKg: Number(pt.weightKg.toFixed(2)),
      ewmaWeightKg: Number(ewma.toFixed(2)),
    })
    prevEwma = ewma
    prevTime = currTime
  })

  const latest = series[series.length - 1]
  let weeklyTrendKg: number | null = null
  if (series.length >= 2) {
    const lookbackIdx = Math.max(0, series.length - Math.min(series.length, 8))
    const refPoint = series[lookbackIdx]
    const spanDays = Math.max(
      1,
      Math.round((new Date(latest.date).getTime() - new Date(refPoint.date).getTime()) / 86400000)
    )
    if (spanDays >= 3) {
      weeklyTrendKg = Number((((latest.ewmaWeightKg - refPoint.ewmaWeightKg) / spanDays) * 7).toFixed(2))
    }
  }

  return {
    series,
    latestEwmaKg: latest.ewmaWeightKg,
    weeklyTrendKg,
  }
}

/**
 * Ecuación fisiológica de Keytel (2005) para gasto calórico real por Frecuencia Cardíaca
 * (ej. sesiones grabadas por reloj Nothing vía Health Connect), calibrada por factor personal.
 */
export function calculateHeartRateCalorieBurn(params: {
  avgHr: number
  durationMinutes: number
  weightKg: number
  age: number
  gender?: string | null
  calibrationFactor?: number
}): number {
  const hr = Math.max(60, Math.min(210, params.avgHr))
  const duration = Math.max(1, params.durationMinutes)
  const weight = Math.max(35, params.weightKg)
  const age = Math.max(14, Math.min(95, params.age))
  const factor = Math.max(0.55, Math.min(1.15, params.calibrationFactor ?? 1.0))

  // kJ/min -> kcal/min (÷ 4.184)
  const kjPerMin =
    params.gender === 'female'
      ? -20.4022 + 0.4472 * hr - 0.1263 * weight + 0.074 * age
      : -55.0969 + 0.6309 * hr + 0.1988 * weight + 0.2017 * age

  const kcalPerMin = Math.max(1.5, Math.min(18, kjPerMin / 4.184))
  return Math.round(kcalPerMin * duration * factor)
}

/**
 * Motor Metabólico Adaptativo ("MacroFactor-style"):
 * Calcula el TDEE empírico real comparando ingesta alimentaria vs tendencia EWMA de peso,
 * y calibra el factor de corrección del reloj inteligente (Nothing Watch / Health Connect).
 */
export function calculateAdaptiveMetabolism(params: {
  profile?: Partial<Profile> | null
  weightHistory: Array<{ date: string; weightKg: number }>
  dailyFoodCalories: Array<{ date: string; calories: number }>
  watchActiveCaloriesByDay?: Array<{ date: string; calories: number }>
}): AdaptiveMetabolismSnapshot {
  const { profile, weightHistory, dailyFoodCalories, watchActiveCaloriesByDay = [] } = params

  const ewmaResult = computeEwmaWeightSeries(weightHistory)
  const fallbackWeight =
    ewmaResult.latestEwmaKg ||
    profile?.weight_kg ||
    profile?.initial_weight_kg ||
    75

  const bmr = calculateBMR(profile, fallbackWeight)
  const activity = profile?.activity_level || 'moderate'
  const theoreticalTdee = calculateTDEE(bmr, activity)

  // Filtrar días con registro real de comida (>= 500 kcal) en los últimos 28 días
  const cutoffDate = new Date(Date.now() - 28 * 86400000).toISOString().split('T')[0]
  const validFoodDays = dailyFoodCalories.filter(
    (d) => d.date >= cutoffDate && d.calories >= 500 && d.calories <= 8000
  )

  const avgDailyIntakeKcal =
    validFoodDays.length > 0
      ? Math.round(validFoodDays.reduce((s, d) => s + d.calories, 0) / validFoodDays.length)
      : null

  const recentEwma = ewmaResult.series.filter((p) => p.date >= cutoffDate)
  const loggedDaysUsed = validFoodDays.length
  const weightDaysUsed = recentEwma.length

  let spanDays = 0
  if (recentEwma.length >= 2) {
    spanDays = Math.round(
      (new Date(recentEwma[recentEwma.length - 1].date).getTime() -
        new Date(recentEwma[0].date).getTime()) /
        86400000
    )
  }

  let confidence: AdaptiveMetabolismSnapshot['confidence'] = 'learning'
  if (loggedDaysUsed >= 14 && weightDaysUsed >= 6 && spanDays >= 14) {
    confidence = 'high'
  } else if (loggedDaysUsed >= 7 && weightDaysUsed >= 3 && spanDays >= 7) {
    confidence = 'medium'
  }

  let calibratedTdee = theoreticalTdee
  if (confidence !== 'learning' && avgDailyIntakeKcal !== null && recentEwma.length >= 2 && spanDays >= 7) {
    const ewmaDeltaKg =
      recentEwma[recentEwma.length - 1].ewmaWeightKg - recentEwma[0].ewmaWeightKg
    const rawEmpiricalTdee = avgDailyIntakeKcal - (ewmaDeltaKg * KCAL_PER_KG_TISSUE) / spanDays

    // Acotar con seguridad (±30% respecto al TDEE teórico) y suavizar según confianza
    const clampedEmpirical = Math.max(
      theoreticalTdee * 0.72,
      Math.min(theoreticalTdee * 1.3, rawEmpiricalTdee)
    )
    const blendWeight = confidence === 'high' ? 0.85 : 0.55
    calibratedTdee = Math.round(theoreticalTdee * (1 - blendWeight) + clampedEmpirical * blendWeight)
  }

  // Calibración del reloj inteligente comparando gasto activo reportado vs gasto activo empírico
  let watchCalibrationFactor = 1.0
  const validWatchDays = watchActiveCaloriesByDay.filter(
    (w) => w.date >= cutoffDate && w.calories >= 50 && w.calories <= 3500
  )
  if (confidence !== 'learning' && validWatchDays.length >= 5) {
    const avgWatchActive =
      validWatchDays.reduce((s, w) => s + w.calories, 0) / validWatchDays.length
    const empiricalActiveBurn = Math.max(120, calibratedTdee - bmr * 1.15)
    const rawRatio = empiricalActiveBurn / Math.max(100, avgWatchActive)
    const clampedRatio = Math.max(0.55, Math.min(1.15, rawRatio))
    const sampleTrust = Math.min(1, validWatchDays.length / 14)
    watchCalibrationFactor = Number((1.0 * (1 - sampleTrust) + clampedRatio * sampleTrust).toFixed(2))
  }

  const progressToNextCalibrationPct =
    confidence === 'high'
      ? 100
      : Math.min(
          99,
          Math.round(((Math.min(loggedDaysUsed, 7) / 7) * 0.6 + (Math.min(weightDaysUsed, 3) / 3) * 0.4) * 100)
        )

  let insightMessage =
    'Aprendiendo tu metabolismo real: registra al menos 7 días de comida y 3 pesajes para autocalibrar tus calorías.'
  if (confidence === 'high') {
    const diff = calibratedTdee - theoreticalTdee
    insightMessage =
      Math.abs(diff) <= 60
        ? `Tu metabolismo real (${calibratedTdee} kcal) coincide con tu perfil teórico.`
        : diff > 0
        ? `Tu metabolismo real es +${diff} kcal/día más alto que la fórmula estándar. Meta ajustada.`
        : `Tu metabolismo real es ${diff} kcal/día más conservador que la fórmula estándar. Meta ajustada.`
  } else if (confidence === 'medium') {
    insightMessage = `Calibración inicial activa (${calibratedTdee} kcal/día). Seguirá afinándose con cada semana de datos.`
  }

  return {
    theoreticalTdee,
    calibratedTdee,
    bmr,
    watchCalibrationFactor,
    ewmaWeightKg: ewmaResult.latestEwmaKg,
    weeklyWeightTrendKg: ewmaResult.weeklyTrendKg,
    avgDailyIntakeKcal,
    loggedDaysUsed,
    weightDaysUsed,
    confidence,
    progressToNextCalibrationPct,
    insightMessage,
    updatedAt: Date.now(),
  }
}

export async function saveAdaptiveSnapshot(snapshot: AdaptiveMetabolismSnapshot): Promise<void> {
  try {
    await AsyncStorage.setItem(ADAPTIVE_METABOLISM_STORAGE_KEY, JSON.stringify(snapshot))
  } catch {}
}

export async function getSavedAdaptiveSnapshot(): Promise<AdaptiveMetabolismSnapshot | null> {
  try {
    const raw = await AsyncStorage.getItem(ADAPTIVE_METABOLISM_STORAGE_KEY)
    return raw ? (JSON.parse(raw) as AdaptiveMetabolismSnapshot) : null
  } catch {
    return null
  }
}

export function getAgeFromProfile(profile?: Partial<Profile> | null): number {
  return calculateAge(profile?.birth_date)
}
