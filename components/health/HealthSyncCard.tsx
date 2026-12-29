import React, { useState } from 'react'
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Platform,
} from 'react-native'
import {
  Activity,
  RefreshCw,
  CheckCircle2,
  Footprints,
  Moon,
  Flame,
  HeartPulse,
  Sparkles,
  BarChart3,
  ChevronDown,
  ChevronUp,
  Watch,
} from 'lucide-react-native'
import { healthSyncService } from '@/lib/services/healthSyncService'
import { useAdaptiveIntelligence } from '@/lib/hooks/useAdaptiveIntelligence'
import { telemetryService } from '@/lib/services/telemetryService'

const FEATURE_LABELS: Record<string, string> = {
  nutrition_log_ai_text: 'Texto Nutricional IA',
  nutrition_scan_plate: 'Escáner de Plato',
  nutrition_scan_label: 'Escáner de Etiqueta',
  nutrition_scan_barcode: 'Código de Barras',
  nutrition_common_foods: 'Alimentos Básicos',
  nutrition_macro_closer: 'Cierra tus Macros',
  workout_session: 'Sesión de Entreno',
  health_sync_watch: 'Sincronización Reloj',
  daily_subjective_checkin: 'Check-in Energía/Hambre',
}

export default function HealthSyncCard() {
  const {
    healthStatus,
    metabolism,
    restingHrBaseline,
    telemetrySummary,
    loading,
    refresh,
    submitSubjectiveCheckin,
  } = useAdaptiveIntelligence()

  const [showTelemetry, setShowTelemetry] = useState(false)
  const [selectedEnergy, setSelectedEnergy] = useState<number | null>(null)
  const [checkinSaved, setCheckinSaved] = useState(false)

  const handleSyncNow = async () => {
    await refresh()
    await telemetryService.trackEvent({
      eventType: 'action_completed',
      screenName: 'profile',
      featureName: 'health_sync_watch',
    })
  }

  const handleRequestAccess = async () => {
    const granted = await healthSyncService.requestPermissions()
    if (granted) {
      await handleSyncNow()
    }
  }

  const handleQuickEnergy = async (val: number) => {
    setSelectedEnergy(val)
    await submitSubjectiveCheckin(val, 3)
    setCheckinSaved(true)
    setTimeout(() => setCheckinSaved(false), 2500)
  }

  const providerName =
    healthStatus?.providerName ||
    (Platform.OS === 'ios' ? 'Apple Health' : 'Health Connect (Watch)')

  const metrics = healthStatus?.syncedMetrics
  const rhr = metrics?.restingHr
  const avgHr = metrics?.avgHr

  return (
    <View style={styles.card}>
      {/* Header */}
      <View style={styles.headerRow}>
        <View style={styles.titleWithIcon}>
          <View style={styles.iconCircle}>
            <Watch size={16} color="#38BDF8" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.cardTitle} numberOfLines={1}>
              Biometría y Reloj Inteligente
            </Text>
            <Text style={styles.cardSub} numberOfLines={1}>
              Fuente: <Text style={{ color: '#38BDF8', fontWeight: '700' }}>{providerName}</Text>
            </Text>
          </View>
        </View>

        <TouchableOpacity
          style={styles.syncBtn}
          onPress={handleSyncNow}
          disabled={loading}
          activeOpacity={0.7}
        >
          {loading ? (
            <ActivityIndicator size="small" color="#38BDF8" />
          ) : (
            <RefreshCw size={14} color="#38BDF8" />
          )}
          <Text style={styles.syncBtnText}>{loading ? 'Sync...' : 'Actualizar'}</Text>
        </TouchableOpacity>
      </View>

      {/* Botón para vincular Health Connect en Android si aún no está autorizado */}
      {Platform.OS === 'android' && !healthStatus?.healthConnectConnected && (
        <TouchableOpacity
          style={styles.connectWatchBtn}
          onPress={handleRequestAccess}
          activeOpacity={0.85}
        >
          <Activity size={14} color="#09090B" />
          <Text style={styles.connectWatchBtnText}>
            Conectar Nothing Watch (Health Connect)
          </Text>
        </TouchableOpacity>
      )}

      {/* Grid de Métricas del Reloj */}
      <View style={styles.metricsGrid}>
        <View style={styles.metricItem}>
          <Footprints size={14} color="#38BDF8" />
          <Text style={styles.metricValue}>
            {metrics?.stepsToday?.toLocaleString() || '0'}
          </Text>
          <Text style={styles.metricLabel}>Pasos</Text>
        </View>

        <View style={styles.metricItem}>
          <Flame size={14} color="#F97316" />
          <Text style={styles.metricValue}>
            {metrics?.calibratedActiveCalories ?? metrics?.activeCaloriesBurned ?? 0} kcal
          </Text>
          <Text style={styles.metricLabel}>
            {metrics && metrics.watchCalibrationFactor !== 1
              ? `Calibrado (×${metrics.watchCalibrationFactor})`
              : 'Activas'}
          </Text>
        </View>

        <View style={styles.metricItem}>
          <Moon size={14} color="#A78BFA" />
          <Text style={styles.metricValue}>{metrics?.sleepHoursToday || '0'}h</Text>
          <Text style={styles.metricLabel}>Sueño</Text>
        </View>

        <View style={styles.metricItem}>
          <HeartPulse size={14} color="#FB7185" />
          <Text style={styles.metricValue}>
            {rhr ? `${rhr}` : avgHr ? `${avgHr}` : '--'}
          </Text>
          <Text style={styles.metricLabel}>
            {rhr ? 'Pulso Rep.' : avgHr ? 'FC Media' : 'FC (Watch)'}
          </Text>
        </View>
      </View>

      {/* Bloque: Motor Metabólico Adaptativo */}
      {metabolism && (
        <View style={styles.adaptiveBox}>
          <View style={styles.adaptiveHeader}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
              <Sparkles size={13} color="#A78BFA" />
              <Text style={styles.adaptiveTitle}>Motor Metabólico Adaptativo</Text>
            </View>
            <View
              style={[
                styles.confidencePill,
                metabolism.confidence !== 'learning' && styles.confidencePillActive,
              ]}
            >
              <Text
                style={[
                  styles.confidencePillText,
                  metabolism.confidence !== 'learning' && styles.confidencePillTextActive,
                ]}
              >
                {metabolism.confidence === 'high'
                  ? 'Calibrado'
                  : metabolism.confidence === 'medium'
                  ? 'Ajustando'
                  : `Aprendiendo ${metabolism.progressToNextCalibrationPct}%`}
              </Text>
            </View>
          </View>

          <View style={styles.adaptiveStatsRow}>
            <View style={styles.adaptiveStat}>
              <Text style={styles.adaptiveStatVal}>{metabolism.calibratedTdee} kcal</Text>
              <Text style={styles.adaptiveStatLbl}>TDEE Real</Text>
            </View>
            <View style={styles.adaptiveStat}>
              <Text style={styles.adaptiveStatVal}>{metabolism.theoreticalTdee} kcal</Text>
              <Text style={styles.adaptiveStatLbl}>Fórmula Base</Text>
            </View>
            <View style={styles.adaptiveStat}>
              <Text style={styles.adaptiveStatVal}>
                {metabolism.ewmaWeightKg ? `${metabolism.ewmaWeightKg} kg` : '--'}
              </Text>
              <Text style={styles.adaptiveStatLbl}>Peso EWMA</Text>
            </View>
          </View>

          <Text style={styles.adaptiveMsg}>{metabolism.insightMessage}</Text>
        </View>
      )}

      {/* Micro Check-in rápido de Energía (nutre Readiness + calibración) */}
      <View style={styles.checkinRow}>
        <Text style={styles.checkinLabel}>
          {checkinSaved ? '✓ Energía registrada para hoy' : '¿Cómo sientes tu energía hoy?'}
        </Text>
        <View style={styles.checkinPills}>
          {[
            { val: 1, label: 'Baja' },
            { val: 3, label: 'Normal' },
            { val: 5, label: 'Alta' },
          ].map((opt) => {
            const active = selectedEnergy === opt.val
            return (
              <TouchableOpacity
                key={opt.val}
                style={[styles.checkinPill, active && styles.checkinPillActive]}
                onPress={() => handleQuickEnergy(opt.val)}
                activeOpacity={0.75}
              >
                <Text style={[styles.checkinPillText, active && styles.checkinPillTextActive]}>
                  {opt.label}
                </Text>
              </TouchableOpacity>
            )
          })}
        </View>
      </View>

      {/* Panel Colapsable: Telemetría y Recorrido de Uso */}
      <TouchableOpacity
        style={styles.telemetryToggleBtn}
        onPress={() => setShowTelemetry((v) => !v)}
        activeOpacity={0.75}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <BarChart3 size={13} color="#38BDF8" />
          <Text style={styles.telemetryToggleText}>
            Recorrido y Uso del Algoritmo ({telemetrySummary?.totalEvents || 0} eventos)
          </Text>
        </View>
        {showTelemetry ? (
          <ChevronUp size={15} color="#A1A1AA" />
        ) : (
          <ChevronDown size={15} color="#A1A1AA" />
        )}
      </TouchableOpacity>

      {showTelemetry && telemetrySummary && (
        <View style={styles.telemetryPanel}>
          <Text style={styles.telemetrySubTitle}>Pantallas con más tiempo (14 días)</Text>
          {telemetrySummary.screens.length === 0 ? (
            <Text style={styles.telemetryEmpty}>
              Navega por la app para empezar a registrar tiempos de recorrido.
            </Text>
          ) : (
            telemetrySummary.screens.slice(0, 4).map((s) => (
              <View key={s.screenName} style={styles.telemetryRow}>
                <Text style={styles.telemetryRowName} numberOfLines={1}>
                  {s.screenName}
                </Text>
                <Text style={styles.telemetryRowVal}>
                  {s.visits} vis. · {Math.round(s.totalDurationMs / 1000)}s total
                </Text>
              </View>
            ))
          )}

          <Text style={[styles.telemetrySubTitle, { marginTop: 8 }]}>
            Funciones más usadas vs menos usadas
          </Text>
          {telemetrySummary.topFeatures.slice(0, 3).map((f) => (
            <View key={f.featureName} style={styles.telemetryRow}>
              <Text style={styles.telemetryRowName} numberOfLines={1}>
                ✓ {FEATURE_LABELS[f.featureName] || f.featureName}
              </Text>
              <Text style={[styles.telemetryRowVal, { color: '#10B981' }]}>
                {f.completedCount} ok / {f.abandonedCount} ab.
              </Text>
            </View>
          ))}
          {telemetrySummary.leastUsedFeatures.slice(0, 2).map((f) => (
            <View key={`low-${f.featureName}`} style={styles.telemetryRow}>
              <Text style={styles.telemetryRowName} numberOfLines={1}>
                · {FEATURE_LABELS[f.featureName] || f.featureName}
              </Text>
              <Text style={styles.telemetryRowVal}>{f.completedCount} usos</Text>
            </View>
          ))}

          {telemetrySummary.aiCorrectionsCount > 0 && (
            <Text style={styles.telemetryCorrectionNote}>
              Correcciones manuales a la IA: {telemetrySummary.aiCorrectionsCount} (desvío medio:{' '}
              {telemetrySummary.avgAiCorrectionPct ?? 0}%)
            </Text>
          )}
        </View>
      )}

      {/* Footer de Estado */}
      <View style={styles.footerRow}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <CheckCircle2 size={12} color="#10B981" />
          <Text style={styles.footerStatusText}>
            {restingHrBaseline
              ? `Pulso base 21d: ${restingHrBaseline} bpm · Biometría activa`
              : 'Sensores activos y calibración adaptativa lista'}
          </Text>
        </View>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#18181B',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: '#27272A',
    marginBottom: 16,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
    marginBottom: 12,
  },
  titleWithIcon: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconCircle: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: 'rgba(56, 189, 248, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: {
    color: '#FAFAFA',
    fontSize: 14,
    fontWeight: '800',
  },
  cardSub: {
    color: '#A1A1AA',
    fontSize: 11,
    marginTop: 1,
  },
  syncBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(56, 189, 248, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.3)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
  },
  syncBtnText: {
    color: '#38BDF8',
    fontSize: 11.5,
    fontWeight: '700',
  },
  connectWatchBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#FAFAFA',
    borderRadius: 12,
    paddingVertical: 9,
    marginBottom: 12,
  },
  connectWatchBtnText: {
    color: '#09090B',
    fontSize: 12,
    fontWeight: '800',
  },
  metricsGrid: {
    flexDirection: 'row',
    backgroundColor: '#27272A',
    borderRadius: 12,
    padding: 10,
    justifyContent: 'space-around',
    borderWidth: 1,
    borderColor: '#3F3F46',
  },
  metricItem: {
    alignItems: 'center',
    gap: 2,
    flex: 1,
  },
  metricValue: {
    color: '#FAFAFA',
    fontSize: 12.5,
    fontWeight: '800',
  },
  metricLabel: {
    color: '#A1A1AA',
    fontSize: 9.5,
    textAlign: 'center',
  },
  adaptiveBox: {
    marginTop: 12,
    backgroundColor: '#121215',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: 'rgba(167, 139, 250, 0.25)',
    gap: 8,
  },
  adaptiveHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  adaptiveTitle: {
    color: '#FAFAFA',
    fontSize: 12,
    fontWeight: '800',
  },
  confidencePill: {
    backgroundColor: '#27272A',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  confidencePillActive: {
    backgroundColor: 'rgba(16, 185, 129, 0.16)',
  },
  confidencePillText: {
    color: '#A1A1AA',
    fontSize: 10,
    fontWeight: '700',
  },
  confidencePillTextActive: {
    color: '#10B981',
  },
  adaptiveStatsRow: {
    flexDirection: 'row',
    gap: 6,
  },
  adaptiveStat: {
    flex: 1,
    backgroundColor: '#18181B',
    borderRadius: 10,
    paddingVertical: 7,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#27272A',
  },
  adaptiveStatVal: {
    color: '#FAFAFA',
    fontSize: 12.5,
    fontWeight: '800',
  },
  adaptiveStatLbl: {
    color: '#71717A',
    fontSize: 9.5,
    fontWeight: '600',
    marginTop: 1,
  },
  adaptiveMsg: {
    color: '#A1A1AA',
    fontSize: 11,
    lineHeight: 16,
  },
  checkinRow: {
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  checkinLabel: {
    color: '#D4D4D8',
    fontSize: 11.5,
    fontWeight: '600',
  },
  checkinPills: {
    flexDirection: 'row',
    gap: 6,
  },
  checkinPill: {
    backgroundColor: '#27272A',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: '#3F3F46',
  },
  checkinPillActive: {
    backgroundColor: '#FAFAFA',
    borderColor: '#FAFAFA',
  },
  checkinPillText: {
    color: '#A1A1AA',
    fontSize: 11,
    fontWeight: '700',
  },
  checkinPillTextActive: {
    color: '#09090B',
  },
  telemetryToggleBtn: {
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#27272A',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  telemetryToggleText: {
    color: '#38BDF8',
    fontSize: 11.5,
    fontWeight: '700',
  },
  telemetryPanel: {
    marginTop: 10,
    backgroundColor: '#121215',
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: '#27272A',
    gap: 4,
  },
  telemetrySubTitle: {
    color: '#A1A1AA',
    fontSize: 10.5,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 2,
  },
  telemetryEmpty: {
    color: '#71717A',
    fontSize: 11,
  },
  telemetryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 2,
  },
  telemetryRowName: {
    color: '#E4E4E7',
    fontSize: 11.5,
    flex: 1,
  },
  telemetryRowVal: {
    color: '#A1A1AA',
    fontSize: 11,
    fontWeight: '600',
  },
  telemetryCorrectionNote: {
    marginTop: 6,
    color: '#C4B5FD',
    fontSize: 11,
    fontWeight: '600',
  },
  footerRow: {
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#27272A',
  },
  footerStatusText: {
    color: '#71717A',
    fontSize: 10.5,
  },
})
