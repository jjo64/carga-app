import { useEffect, useMemo } from 'react'
import { useWorkoutHistory, calculateStreak } from './useWorkout'
import { useSteps } from './useSteps'
import { useNutrition } from './useNutrition'
import { gamificationService } from '../services/gamificationService'

export function useGamification() {
  const { history } = useWorkoutHistory()
  const { todayRecord: todaySteps, weeklySteps } = useSteps()
  const { history30Days } = useNutrition()

  const currentStreak = useMemo(() => calculateStreak(history), [history])

  const gamificationState = useMemo(() => {
    return gamificationService.calculateGamificationState({
      history,
      currentStreakDays: currentStreak,
      todaySteps: todaySteps?.steps || 0,
      weeklySteps,
      nutritionDays: history30Days?.days || [],
    })
  }, [history, currentStreak, todaySteps, weeklySteps, history30Days])

  useEffect(() => {
    // Check if store review can be prompted after workouts
    gamificationService.checkAndPromptStoreReview(history.length, currentStreak)
  }, [history.length, currentStreak])

  return {
    ...gamificationState,
  }
}
