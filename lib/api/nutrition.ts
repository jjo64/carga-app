import { supabase } from '../supabase'
import { FoodItemParsed, FoodLog, MealType } from '@/types'
import { aiService } from '../services/ai'

export interface NutritionAnalysisResult {
  foods: FoodItemParsed[]
  totals: {
    calories: number
    protein_g: number
    carbs_g: number
    fat_g: number
  }
  overall_confidence: 'high' | 'medium' | 'low'
  ai_notes?: string
}

export async function analyzeNutrition(
  rawInput: string,
  _mealType: MealType
): Promise<NutritionAnalysisResult> {
  const { data } = await aiService.parseNaturalMeal(rawInput)
  return {
    foods: data.items.map((it) => ({
      name: it.name,
      brand: it.brand || null,
      quantity_g: it.grams,
      unit_or_portion: it.unitOrPortion || null,
      calories: it.calories,
      protein_g: it.protein,
      carbs_g: it.carbs,
      fat_g: it.fat,
      confidence: 'high',
    })),
    totals: {
      calories: data.totalCalories,
      protein_g: data.totalProtein,
      carbs_g: data.totalCarbs,
      fat_g: data.totalFat,
    },
    overall_confidence: 'high',
  }
}

export async function saveFoodLog(params: {
  userId: string
  rawInput: string
  mealType: MealType
  date: string
  result: NutritionAnalysisResult
}): Promise<{ data: FoodLog | null; error: Error | null }> {
  const { data, error } = await supabase
    .from('food_logs')
    .insert({
      user_id: params.userId,
      date: params.date,
      meal_type: params.mealType,
      raw_input: params.rawInput,
      foods_parsed: params.result.foods,
      calories: params.result.totals.calories,
      protein_g: params.result.totals.protein_g,
      carbs_g: params.result.totals.carbs_g,
      fat_g: params.result.totals.fat_g,
      ai_confidence: params.result.overall_confidence,
      ai_notes: params.result.ai_notes || null,
    })
    .select()
    .single()

  return { data: data as FoodLog, error }
}

export async function getDailyFoodLogs(
  userId: string,
  date: string
): Promise<FoodLog[]> {
  const { data, error } = await supabase
    .from('food_logs')
    .select('*')
    .eq('user_id', userId)
    .eq('date', date)
    .order('created_at', { ascending: false })

  if (error || !data) return []
  return data as FoodLog[]
}

export async function getFoodLogsDateRange(
  userId: string,
  startDate: string,
  endDate: string
): Promise<FoodLog[]> {
  const { data, error } = await supabase
    .from('food_logs')
    .select('*')
    .eq('user_id', userId)
    .gte('date', startDate)
    .lte('date', endDate)
    .order('date', { ascending: true })
    .order('created_at', { ascending: true })

  if (error || !data) return []
  return data as FoodLog[]
}


export async function updateFoodLog(params: {
  foodLogId: string
  mealType: MealType
  rawInput: string
  foodsParsed: FoodItemParsed[]
  calories: number
  proteinG: number
  carbsG: number
  fatG: number
}): Promise<{ data: FoodLog | null; error: Error | null }> {
  const { data, error } = await supabase
    .from('food_logs')
    .update({
      meal_type: params.mealType,
      raw_input: params.rawInput,
      foods_parsed: params.foodsParsed,
      calories: params.calories,
      protein_g: params.proteinG,
      carbs_g: params.carbsG,
      fat_g: params.fatG,
    })
    .eq('id', params.foodLogId)
    .select()
    .single()

  return { data: data as FoodLog, error }
}

export async function deleteFoodLog(foodLogId: string): Promise<{ error: Error | null }> {
  const { error } = await supabase
    .from('food_logs')
    .delete()
    .eq('id', foodLogId)

  return { error }
}

export async function ocrLabel(
  imageBase64: string,
  mediaType: string = 'image/jpeg'
) {
  const dataUri = imageBase64.startsWith('data:') ? imageBase64 : `data:${mediaType};base64,${imageBase64}`
  const { data } = await aiService.scanNutritionLabel(dataUri)
  return data
}
