import AsyncStorage from '@react-native-async-storage/async-storage'
import { supabase } from '@/lib/supabase'

export type TelemetryEventType =
  | 'screen_view'
  | 'action_completed'
  | 'action_abandoned'
  | 'ai_correction'
  | 'check_in'

export interface TelemetryEventInput {
  eventType: TelemetryEventType
  screenName: string
  featureName: string
  durationMs?: number
  metadata?: Record<string, any>
}

interface QueuedTelemetryEvent extends TelemetryEventInput {
  createdAt: string
}

export interface FeatureTelemetrySummary {
  featureName: string
  completedCount: number
  abandonedCount: number
  correctionsCount: number
  totalDurationMs: number
}

export interface ScreenTelemetrySummary {
  screenName: string
  visits: number
  totalDurationMs: number
  avgDurationSec: number
}

export interface TelemetryInsightsSummary {
  totalEvents: number
  screens: ScreenTelemetrySummary[]
  topFeatures: FeatureTelemetrySummary[]
  leastUsedFeatures: FeatureTelemetrySummary[]
  aiCorrectionsCount: number
  avgAiCorrectionPct: number | null
}

const TELEMETRY_QUEUE_KEY = '@carga_telemetry_queue_v1'
const TELEMETRY_HISTORY_KEY = '@carga_telemetry_local_history_v1'
const MAX_LOCAL_HISTORY = 400
const KNOWN_CORE_FEATURES = [
  'nutrition_log_ai_text',
  'nutrition_scan_plate',
  'nutrition_scan_label',
  'nutrition_scan_barcode',
  'nutrition_common_foods',
  'nutrition_macro_closer',
  'workout_session',
  'health_sync_watch',
]

let flushTimer: ReturnType<typeof setTimeout> | null = null
let isFlushing = false

async function readJsonArray<T>(key: string): Promise<T[]> {
  try {
    const raw = await AsyncStorage.getItem(key)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export const telemetryService = {
  async trackEvent(input: TelemetryEventInput): Promise<void> {
    const event: QueuedTelemetryEvent = {
      ...input,
      durationMs: Math.max(0, Math.round(input.durationMs || 0)),
      metadata: input.metadata || {},
      createdAt: new Date().toISOString(),
    }

    try {
      const [queue, history] = await Promise.all([
        readJsonArray<QueuedTelemetryEvent>(TELEMETRY_QUEUE_KEY),
        readJsonArray<QueuedTelemetryEvent>(TELEMETRY_HISTORY_KEY),
      ])

      const nextQueue = [...queue, event].slice(-100)
      const nextHistory = [event, ...history].slice(0, MAX_LOCAL_HISTORY)

      await Promise.all([
        AsyncStorage.setItem(TELEMETRY_QUEUE_KEY, JSON.stringify(nextQueue)),
        AsyncStorage.setItem(TELEMETRY_HISTORY_KEY, JSON.stringify(nextHistory)),
      ])

      if (nextQueue.length >= 10) {
        this.flushToSupabase().catch(() => {})
      } else if (!flushTimer) {
        flushTimer = setTimeout(() => {
          flushTimer = null
          this.flushToSupabase().catch(() => {})
        }, 25000)
      }
    } catch {
      // Silencioso para nunca bloquear UX
    }
  },

  async flushToSupabase(): Promise<number> {
    if (isFlushing) return 0
    isFlushing = true
    try {
      const { data: sessionRes } = await supabase.auth.getSession()
      const userId = sessionRes?.session?.user?.id
      if (!userId) return 0

      const queue = await readJsonArray<QueuedTelemetryEvent>(TELEMETRY_QUEUE_KEY)
      if (queue.length === 0) return 0

      const rows = queue.map((e) => ({
        user_id: userId,
        created_at: e.createdAt,
        event_type: e.eventType,
        screen_name: e.screenName,
        feature_name: e.featureName,
        duration_ms: e.durationMs || 0,
        metadata: e.metadata || {},
      }))

      const { error } = await supabase.from('user_telemetry_events').insert(rows)
      if (!error) {
        await AsyncStorage.setItem(TELEMETRY_QUEUE_KEY, JSON.stringify([]))
        return rows.length
      }
      return 0
    } catch {
      return 0
    } finally {
      isFlushing = false
    }
  },

  async getInsightsSummary(userId?: string): Promise<TelemetryInsightsSummary> {
    let events: QueuedTelemetryEvent[] = await readJsonArray<QueuedTelemetryEvent>(
      TELEMETRY_HISTORY_KEY
    )

    if (userId) {
      try {
        const since = new Date(Date.now() - 14 * 86400000).toISOString()
        const { data, error } = await supabase
          .from('user_telemetry_events')
          .select('event_type, screen_name, feature_name, duration_ms, metadata, created_at')
          .eq('user_id', userId)
          .gte('created_at', since)
          .order('created_at', { ascending: false })
          .limit(400)

        if (!error && data && data.length > 0) {
          const remoteEvents: QueuedTelemetryEvent[] = data.map((d: any) => ({
            eventType: d.event_type,
            screenName: d.screen_name,
            featureName: d.feature_name,
            durationMs: d.duration_ms || 0,
            metadata: d.metadata || {},
            createdAt: d.created_at,
          }))
          // Combinar remotos + cola local pendiente sin duplicar
          const queue = await readJsonArray<QueuedTelemetryEvent>(TELEMETRY_QUEUE_KEY)
          events = [...queue, ...remoteEvents]
        }
      } catch {
        // Usar historial local si falla red o migración aún no ejecutada
      }
    }

    const screenMap = new Map<string, { visits: number; totalMs: number }>()
    const featureMap = new Map<string, FeatureTelemetrySummary>()
    let aiCorrectionsCount = 0
    let aiDeltaSum = 0

    for (const f of KNOWN_CORE_FEATURES) {
      featureMap.set(f, {
        featureName: f,
        completedCount: 0,
        abandonedCount: 0,
        correctionsCount: 0,
        totalDurationMs: 0,
      })
    }

    for (const ev of events) {
      if (ev.eventType === 'screen_view') {
        const prev = screenMap.get(ev.screenName) || { visits: 0, totalMs: 0 }
        prev.visits += 1
        prev.totalMs += ev.durationMs || 0
        screenMap.set(ev.screenName, prev)
      }

      const feat = featureMap.get(ev.featureName) || {
        featureName: ev.featureName,
        completedCount: 0,
        abandonedCount: 0,
        correctionsCount: 0,
        totalDurationMs: 0,
      }
      feat.totalDurationMs += ev.durationMs || 0

      if (ev.eventType === 'action_completed' || ev.eventType === 'check_in') {
        feat.completedCount += 1
      } else if (ev.eventType === 'action_abandoned') {
        feat.abandonedCount += 1
      } else if (ev.eventType === 'ai_correction') {
        feat.correctionsCount += 1
        aiCorrectionsCount += 1
        const pct = Number(ev.metadata?.deltaPercent)
        if (!isNaN(pct)) aiDeltaSum += Math.abs(pct)
      }

      featureMap.set(ev.featureName, feat)
    }

    const screens: ScreenTelemetrySummary[] = Array.from(screenMap.entries())
      .map(([screenName, v]) => ({
        screenName,
        visits: v.visits,
        totalDurationMs: v.totalMs,
        avgDurationSec: v.visits > 0 ? Math.round(v.totalMs / v.visits / 1000) : 0,
      }))
      .sort((a, b) => b.totalDurationMs - a.totalDurationMs || b.visits - a.visits)

    const allFeatures = Array.from(featureMap.values()).filter(
      (f) => f.featureName !== 'navigation'
    )
    const topFeatures = [...allFeatures]
      .filter((f) => f.completedCount > 0 || f.abandonedCount > 0)
      .sort((a, b) => b.completedCount - a.completedCount)
      .slice(0, 5)

    const leastUsedFeatures = [...allFeatures]
      .sort((a, b) => a.completedCount - b.completedCount)
      .slice(0, 4)

    return {
      totalEvents: events.length,
      screens,
      topFeatures,
      leastUsedFeatures,
      aiCorrectionsCount,
      avgAiCorrectionPct:
        aiCorrectionsCount > 0 ? Math.round(aiDeltaSum / aiCorrectionsCount) : null,
    }
  },
}
