import React, { useState } from 'react'
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Modal,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Award, Zap, ChevronRight, Lock, CheckCircle2, X, Target } from 'lucide-react-native'
import { useGamification } from '@/lib/hooks/useGamification'
import { AchievementBadge } from '@/lib/services/gamificationService'

type BadgeFilter = 'all' | 'workout' | 'nutrition' | 'consistency'

export default function GamificationCard() {
  const insets = useSafeAreaInsets()
  const {
    level,
    levelTitle,
    currentXp,
    xpToNextLevel,
    levelProgress,
    badges,
    unlockedBadgesCount,
    weeklyChallenges,
    completedWeeklyCount,
  } = useGamification()

  const [selectedBadge, setSelectedBadge] = useState<AchievementBadge | null>(null)
  const [showAllBadgesModal, setShowAllBadgesModal] = useState(false)
  const [badgeFilter, setBadgeFilter] = useState<BadgeFilter>('all')

  const filteredBadges = badges.filter((b) => {
    if (badgeFilter === 'all') return true
    if (badgeFilter === 'workout') return b.category === 'workout'
    if (badgeFilter === 'nutrition') return b.category === 'nutrition' || b.category === 'community'
    return b.category === 'streak' || b.category === 'steps'
  })

  return (
    <View style={styles.container}>
      {/* Header con Nivel y XP */}
      <View style={styles.levelHeaderRow}>
        <View style={styles.levelBadge}>
          <Text style={styles.levelBadgeText}>Nivel {level}</Text>
        </View>
        <View style={{ flex: 1, marginLeft: 10 }}>
          <Text style={styles.levelTitle} numberOfLines={1}>{levelTitle}</Text>
          <Text style={styles.xpSubtext} numberOfLines={1}>
            {currentXp} XP totales · <Text style={{ color: '#38BDF8' }}>{xpToNextLevel} XP para subir</Text>
          </Text>
        </View>
      </View>

      {/* Barra de Progreso de Nivel */}
      <View style={styles.progressBarBackground}>
        <View style={[styles.progressBarFill, { width: `${Math.round(levelProgress * 100)}%` }]} />
      </View>

      {/* Retos Semanales Activos */}
      <View style={styles.challengesSection}>
        <View style={styles.badgesSectionHeader}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Target size={13} color="#A78BFA" />
            <Text style={styles.badgesSectionTitle}>
              Retos de la Semana ({completedWeeklyCount}/{weeklyChallenges.length})
            </Text>
          </View>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.challengesScroll}>
          {weeklyChallenges.map((ch) => {
            const pct = Math.round(ch.progress * 100)
            return (
              <View
                key={ch.id}
                style={[styles.challengeCard, ch.completed && styles.challengeCardCompleted]}
              >
                <View style={styles.challengeTopRow}>
                  <Text style={styles.challengeTitle} numberOfLines={1}>{ch.title}</Text>
                  <Text style={[styles.challengeXp, ch.completed && { color: '#10B981' }]}>
                    {ch.completed ? 'Completado' : `+${ch.xpReward} XP`}
                  </Text>
                </View>
                <Text style={styles.challengeSub} numberOfLines={1}>
                  {ch.currentValue.toLocaleString()} / {ch.targetValue.toLocaleString()} {ch.unit}
                </Text>
                <View style={styles.challengeBarBg}>
                  <View
                    style={[
                      styles.challengeBarFill,
                      {
                        width: `${pct}%`,
                        backgroundColor: ch.completed ? '#10B981' : '#A78BFA',
                      },
                    ]}
                  />
                </View>
              </View>
            )
          })}
        </ScrollView>
      </View>

      {/* Medallas Destacadas */}
      <View style={styles.badgesSectionHeader}>
        <Text style={styles.badgesSectionTitle}>
          Medallas y Logros ({unlockedBadgesCount}/{badges.length})
        </Text>
        <TouchableOpacity
          onPress={() => setShowAllBadgesModal(true)}
          style={{ flexDirection: 'row', alignItems: 'center' }}
        >
          <Text style={styles.viewAllBadgesText}>Ver todas</Text>
          <ChevronRight size={14} color="#38BDF8" />
        </TouchableOpacity>
      </View>

      {/* Carrusel de Medallas */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.badgesScroll}>
        {badges.map((badge) => (
          <TouchableOpacity
            key={badge.id}
            style={[styles.badgeChip, badge.unlocked ? styles.badgeChipUnlocked : styles.badgeChipLocked]}
            onPress={() => setSelectedBadge(badge)}
            activeOpacity={0.75}
          >
            <Text style={styles.badgeIcon}>{badge.icon}</Text>
            <Text style={[styles.badgeName, !badge.unlocked && styles.badgeNameLocked]} numberOfLines={1}>
              {badge.title}
            </Text>
            {badge.unlocked ? (
              <CheckCircle2 size={12} color="#10B981" />
            ) : (
              <Lock size={12} color="#71717A" />
            )}
          </TouchableOpacity>
        ))}
      </ScrollView>

      {/* Modal de Detalle de Medalla */}
      <Modal
        visible={!!selectedBadge}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedBadge(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.badgeDetailCard}>
            <TouchableOpacity
              style={styles.closeModalBtn}
              onPress={() => setSelectedBadge(null)}
            >
              <X size={18} color="#A1A1AA" />
            </TouchableOpacity>

            <Text style={styles.badgeDetailIcon}>{selectedBadge?.icon}</Text>
            <Text style={styles.badgeDetailTitle}>{selectedBadge?.title}</Text>
            <Text style={styles.badgeDetailDesc}>{selectedBadge?.description}</Text>

            <View style={styles.badgeRewardBox}>
              <Zap size={14} color="#F59E0B" />
              <Text style={styles.badgeRewardText}>Recompensa: +{selectedBadge?.xpReward} XP</Text>
            </View>

            <View style={styles.badgeProgressContainer}>
              <View style={styles.badgeProgressRow}>
                <Text style={styles.badgeProgressLabel}>Progreso</Text>
                <Text style={styles.badgeProgressVal}>
                  {selectedBadge?.currentValue} / {selectedBadge?.targetValue}
                </Text>
              </View>
              <View style={styles.progressBarBackground}>
                <View
                  style={[
                    styles.progressBarFill,
                    {
                      width: `${Math.round((selectedBadge?.progress || 0) * 100)}%`,
                      backgroundColor: selectedBadge?.unlocked ? '#10B981' : '#38BDF8',
                    },
                  ]}
                />
              </View>
            </View>

            {selectedBadge?.unlocked ? (
              <View style={styles.statusUnlockedBox}>
                <CheckCircle2 size={16} color="#10B981" />
                <Text style={styles.statusUnlockedText}>¡Logro Desbloqueado!</Text>
              </View>
            ) : (
              <View style={styles.statusLockedBox}>
                <Lock size={14} color="#71717A" />
                <Text style={styles.statusLockedText}>En progreso</Text>
              </View>
            )}
          </View>
        </View>
      </Modal>

      {/* Modal de Todas las Medallas */}
      <Modal
        visible={showAllBadgesModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowAllBadgesModal(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.allBadgesCard, { paddingBottom: Math.max(insets.bottom, 20) }]}>
            <View style={styles.allBadgesHeader}>
              <View style={{ flex: 1, marginRight: 10 }}>
                <Text style={styles.allBadgesTitle} numberOfLines={1}>Colección de Logros</Text>
                <Text style={styles.allBadgesSub}>
                  {unlockedBadgesCount} de {badges.length} desbloqueados
                </Text>
              </View>
              <TouchableOpacity onPress={() => setShowAllBadgesModal(false)} style={styles.modalClosePill}>
                <X size={18} color="#FAFAFA" />
              </TouchableOpacity>
            </View>

            {/* Category Filter Pills */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={{ flexGrow: 0, marginBottom: 14 }}
              contentContainerStyle={styles.filterPillsRow}
            >
              {(
                [
                  { id: 'all', label: 'Todos' },
                  { id: 'workout', label: 'Entreno' },
                  { id: 'nutrition', label: 'Nutrición' },
                  { id: 'consistency', label: 'Constancia' },
                ] as { id: BadgeFilter; label: string }[]
              ).map((tab) => {
                const active = badgeFilter === tab.id
                return (
                  <TouchableOpacity
                    key={tab.id}
                    style={[styles.filterPillBtn, active && styles.filterPillBtnActive]}
                    onPress={() => setBadgeFilter(tab.id)}
                    activeOpacity={0.8}
                  >
                    <Text style={[styles.filterPillText, active && styles.filterPillTextActive]} numberOfLines={1}>
                      {tab.label}
                    </Text>
                  </TouchableOpacity>
                )
              })}
            </ScrollView>

            <ScrollView showsVerticalScrollIndicator={false}>
              <View style={{ gap: 10 }}>
                {filteredBadges.map((b) => {
                  const pct = Math.round(b.progress * 100)
                  return (
                    <View
                      key={b.id}
                      style={[styles.allBadgeRow, b.unlocked ? styles.allBadgeRowUnlocked : styles.allBadgeRowLocked]}
                    >
                      <Text style={{ fontSize: 24 }}>{b.icon}</Text>
                      <View style={{ flex: 1, marginLeft: 10, gap: 4 }}>
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                          <Text style={styles.allBadgeName} numberOfLines={1}>{b.title}</Text>
                          <Text style={{ color: '#F59E0B', fontSize: 11, fontWeight: '700' }}>+{b.xpReward} XP</Text>
                        </View>
                        <Text style={styles.allBadgeDesc}>{b.description}</Text>
                        <View style={styles.allBadgeProgressRow}>
                          <View style={styles.allBadgeBarBg}>
                            <View
                              style={[
                                styles.allBadgeBarFill,
                                {
                                  width: `${pct}%`,
                                  backgroundColor: b.unlocked ? '#10B981' : '#38BDF8',
                                },
                              ]}
                            />
                          </View>
                          <Text style={{ color: b.unlocked ? '#10B981' : '#A1A1AA', fontSize: 10.5, fontWeight: '700' }}>
                            {b.unlocked ? 'Conseguido' : `${pct}%`}
                          </Text>
                        </View>
                      </View>
                    </View>
                  )
                })}
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#18181B',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: '#27272A',
    marginBottom: 16,
  },
  levelHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  levelBadge: {
    backgroundColor: 'rgba(167, 139, 250, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(167, 139, 250, 0.45)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
  },
  levelBadgeText: {
    color: '#C4B5FD',
    fontSize: 13,
    fontWeight: '800',
  },
  levelTitle: {
    color: '#FAFAFA',
    fontSize: 14.5,
    fontWeight: '800',
  },
  xpSubtext: {
    color: '#A1A1AA',
    fontSize: 11.5,
    marginTop: 2,
  },
  progressBarBackground: {
    height: 6,
    backgroundColor: '#27272A',
    borderRadius: 3,
    overflow: 'hidden',
    marginBottom: 14,
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: '#38BDF8',
    borderRadius: 3,
  },
  challengesSection: {
    marginBottom: 14,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#27272A',
  },
  challengesScroll: {
    flexDirection: 'row',
    gap: 10,
    paddingVertical: 2,
  },
  challengeCard: {
    width: 195,
    backgroundColor: '#121215',
    borderRadius: 14,
    padding: 11,
    borderWidth: 1,
    borderColor: '#27272A',
    gap: 5,
  },
  challengeCardCompleted: {
    borderColor: 'rgba(16, 185, 129, 0.35)',
    backgroundColor: 'rgba(16, 185, 129, 0.06)',
  },
  challengeTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  challengeTitle: {
    flex: 1,
    color: '#FAFAFA',
    fontSize: 12,
    fontWeight: '700',
  },
  challengeXp: {
    color: '#A78BFA',
    fontSize: 10,
    fontWeight: '800',
  },
  challengeSub: {
    color: '#A1A1AA',
    fontSize: 11,
    fontWeight: '600',
  },
  challengeBarBg: {
    height: 4,
    backgroundColor: '#27272A',
    borderRadius: 2,
    overflow: 'hidden',
    marginTop: 2,
  },
  challengeBarFill: {
    height: '100%',
    borderRadius: 2,
  },
  badgesSectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  badgesSectionTitle: {
    color: '#FAFAFA',
    fontSize: 12.5,
    fontWeight: '700',
  },
  viewAllBadgesText: {
    color: '#38BDF8',
    fontSize: 12,
    fontWeight: '600',
    marginRight: 2,
  },
  badgesScroll: {
    flexDirection: 'row',
    gap: 8,
    paddingVertical: 2,
  },
  badgeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
  },
  badgeChipUnlocked: {
    backgroundColor: 'rgba(16, 185, 129, 0.1)',
    borderColor: 'rgba(16, 185, 129, 0.3)',
  },
  badgeChipLocked: {
    backgroundColor: '#27272A',
    borderColor: '#3F3F46',
  },
  badgeIcon: {
    fontSize: 14,
  },
  badgeName: {
    color: '#FAFAFA',
    fontSize: 11.5,
    fontWeight: '600',
    maxWidth: 140,
  },
  badgeNameLocked: {
    color: '#A1A1AA',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.8)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  badgeDetailCard: {
    backgroundColor: '#121215',
    borderRadius: 22,
    padding: 24,
    width: '100%',
    maxWidth: 340,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#27272A',
  },
  closeModalBtn: {
    position: 'absolute',
    top: 14,
    right: 14,
    padding: 4,
  },
  badgeDetailIcon: {
    fontSize: 48,
    marginBottom: 12,
  },
  badgeDetailTitle: {
    color: '#FAFAFA',
    fontSize: 17,
    fontWeight: '800',
    textAlign: 'center',
  },
  badgeDetailDesc: {
    color: '#A1A1AA',
    fontSize: 13,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 18,
  },
  badgeRewardBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(245, 158, 11, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.25)',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 8,
    marginTop: 14,
  },
  badgeRewardText: {
    color: '#F59E0B',
    fontSize: 12,
    fontWeight: '700',
  },
  badgeProgressContainer: {
    width: '100%',
    marginTop: 16,
  },
  badgeProgressRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  badgeProgressLabel: {
    color: '#A1A1AA',
    fontSize: 11.5,
  },
  badgeProgressVal: {
    color: '#FAFAFA',
    fontSize: 11.5,
    fontWeight: '700',
  },
  statusUnlockedBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(16, 185, 129, 0.15)',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    marginTop: 18,
  },
  statusUnlockedText: {
    color: '#10B981',
    fontSize: 13,
    fontWeight: '700',
  },
  statusLockedBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#27272A',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    marginTop: 18,
  },
  statusLockedText: {
    color: '#A1A1AA',
    fontSize: 13,
    fontWeight: '600',
  },
  allBadgesCard: {
    backgroundColor: '#121215',
    borderRadius: 22,
    padding: 20,
    width: '100%',
    maxHeight: '82%',
    borderWidth: 1,
    borderColor: '#27272A',
  },
  allBadgesHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  allBadgesTitle: {
    color: '#FAFAFA',
    fontSize: 18,
    fontWeight: '800',
  },
  allBadgesSub: {
    color: '#A1A1AA',
    fontSize: 12,
    marginTop: 2,
  },
  modalClosePill: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#18181B',
    borderWidth: 1,
    borderColor: '#27272A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterPillsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  filterPillBtn: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 9999,
    backgroundColor: '#18181B',
    borderWidth: 1,
    borderColor: '#27272A',
  },
  filterPillBtnActive: {
    backgroundColor: '#FAFAFA',
    borderColor: '#FAFAFA',
  },
  filterPillText: {
    color: '#A1A1AA',
    fontSize: 12,
    fontWeight: '700',
  },
  filterPillTextActive: {
    color: '#09090B',
    fontWeight: '800',
  },
  allBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  allBadgeRowUnlocked: {
    backgroundColor: 'rgba(16, 185, 129, 0.08)',
    borderColor: 'rgba(16, 185, 129, 0.25)',
  },
  allBadgeRowLocked: {
    backgroundColor: '#18181B',
    borderColor: '#27272A',
  },
  allBadgeName: {
    flex: 1,
    color: '#FAFAFA',
    fontSize: 13.5,
    fontWeight: '700',
  },
  allBadgeDesc: {
    color: '#A1A1AA',
    fontSize: 11.5,
  },
  allBadgeProgressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  allBadgeBarBg: {
    flex: 1,
    height: 4,
    backgroundColor: '#27272A',
    borderRadius: 2,
    overflow: 'hidden',
  },
  allBadgeBarFill: {
    height: '100%',
    borderRadius: 2,
  },
})
