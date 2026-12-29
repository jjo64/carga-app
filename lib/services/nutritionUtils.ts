import {
  NutritionalLabelResult,
  NaturalMealItem,
  MicronutrientItem,
  FoodVisionResult,
} from './ai/types'
import { COMMON_FOODS_DATABASE, CommonFoodItem } from '@/constants/commonFoodsDatabase'

export interface FoodProduct {
  id: string
  barcode?: string | null
  name: string
  brand?: string | null
  servingSizeG: number
  servingName: string
  calories: number // ¡Siempre en kcal!
  energyKj?: number
  protein: number
  carbs: number
  fat: number
  sugars?: number
  saturatedFat?: number
  saltG?: number
  fiber?: number
  sodiumMg?: number
  micronutrients?: MicronutrientItem[]
  ingredients?: string[]
  ultraProcessedScore?: number // 1 (Limpio) a 10 (Ultraprocesado)
  dataSource: 'verified' | 'openfoodfacts' | 'ai_scan' | 'user'
  sourceLabel?: string
  isVerified?: boolean
  verifiedCount?: number
  createdBy?: string | null
}

export const KJ_TO_KCAL = 4.184

export function normalizeFoodText(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s.%]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Valida la consistencia termodinámica de los macros:
 * (Proteína * 4) + (Carbohidratos * 4) + (Grasas * 9) ≈ Calorías
 */
export function validateMacroThermodynamics(
  calories: number,
  protein: number,
  carbs: number,
  fat: number
): {
  isValid: boolean
  calculatedCalories: number
  differencePercent: number
} {
  const calculated = protein * 4 + carbs * 4 + fat * 9
  if (calories <= 0) {
    return {
      isValid: calculated <= 5,
      calculatedCalories: Math.round(calculated),
      differencePercent: calculated > 5 ? 100 : 0,
    }
  }
  const diff = Math.abs(calculated - calories)
  const diffPercent = (diff / calories) * 100
  return {
    isValid: diffPercent <= 25, // Tolerancia 25% por fibra/alcoholes/redondeo de etiqueta
    calculatedCalories: Math.round(calculated),
    differencePercent: Math.round(diffPercent),
  }
}

/**
 * Validación programática post-parse de tablas nutricionales.
 * Corrige confusiones de LLMs (kJ vs kcal), inconsistencias termodinámicas y límites de sub-macros.
 */
export function sanitizeNutritionalLabelValues(data: NutritionalLabelResult): NutritionalLabelResult {
  if (!data || !data.per100g) return data
  const p100 = { ...data.per100g }

  // 1. Detección y corrección de inversión kJ / kcal
  if (typeof p100.energyKj === 'number' && p100.energyKj > 0 && p100.calories > p100.energyKj) {
    const tempKj = p100.calories
    const tempKcal = p100.energyKj
    p100.calories = Math.round(tempKcal)
    p100.energyKj = Math.round(tempKj)
  }

  // 2. Si calories parece un valor en kJ (> 950 para alimentos que no son 100% grasa pura)
  if (p100.calories > 950 && (p100.fat || 0) < 99) {
    p100.energyKj = p100.calories
    p100.calories = Math.round(p100.energyKj / KJ_TO_KCAL)
  }

  // 3. Si energyKj falta pero tenemos calories, o viceversa
  if ((!p100.energyKj || p100.energyKj <= 0) && p100.calories > 0) {
    p100.energyKj = Math.round(p100.calories * KJ_TO_KCAL)
  } else if (p100.calories <= 0 && typeof p100.energyKj === 'number' && p100.energyKj > 0) {
    p100.calories = Math.round(p100.energyKj / KJ_TO_KCAL)
  }

  // 4. Validación termodinámica Atwater
  const atwaterCalories = Math.round(
    (p100.protein || 0) * 4 + (p100.carbs || 0) * 4 + (p100.fat || 0) * 9
  )
  if (atwaterCalories > 0 && p100.calories > 0) {
    const diffRatio = Math.abs(atwaterCalories - p100.calories) / p100.calories
    if (diffRatio > 0.5 && Math.abs(p100.calories / KJ_TO_KCAL - atwaterCalories) < atwaterCalories * 0.25) {
      p100.energyKj = p100.calories
      p100.calories = Math.round(p100.calories / KJ_TO_KCAL)
    }
  }

  // 5. Restricciones biológicas de sub-macros
  if (typeof p100.sugars === 'number' && p100.sugars > p100.carbs) {
    p100.sugars = p100.carbs
  }
  if (typeof p100.saturatedFat === 'number' && p100.saturatedFat > (p100.fat || 0)) {
    p100.saturatedFat = p100.fat
  }

  return {
    ...data,
    per100g: p100,
  }
}

/**
 * Validación termodinámica post-parse para fotos de platos (scanMealPlate).
 * Reconcilia ítems con Atwater y recalcula los totales sumando exactamente los ítems.
 */
export function sanitizeFoodVisionResult(data: FoodVisionResult): FoodVisionResult {
  const sanitizedItems = (data.items || []).map((item) => {
    const grams = Math.max(1, Math.round(item.estimatedGrams || 100))
    const protein = Number(Math.max(0, item.protein || 0).toFixed(1))
    const carbs = Number(Math.max(0, item.carbs || 0).toFixed(1))
    const fat = Number(Math.max(0, item.fat || 0).toFixed(1))
    const atwater = Math.round(protein * 4 + carbs * 4 + fat * 9)

    let calories = Math.round(Math.max(0, item.calories || 0))
    if (atwater > 0) {
      if (calories <= 0 || Math.abs(calories - atwater) / Math.max(1, atwater) > 0.3) {
        calories = atwater
      }
    }

    return {
      ...item,
      estimatedGrams: grams,
      calories,
      protein,
      carbs,
      fat,
    }
  })

  const totalCalories = sanitizedItems.reduce((s, i) => s + i.calories, 0)
  const totalProtein = Number(sanitizedItems.reduce((s, i) => s + i.protein, 0).toFixed(1))
  const totalCarbs = Number(sanitizedItems.reduce((s, i) => s + i.carbs, 0).toFixed(1))
  const totalFat = Number(sanitizedItems.reduce((s, i) => s + i.fat, 0).toFixed(1))

  return {
    ...data,
    items: sanitizedItems,
    estimatedTotalCalories: totalCalories,
    estimatedTotalMacros: {
      protein: totalProtein,
      carbs: totalCarbs,
      fat: totalFat,
    },
  }
}

/**
 * Busca el mejor alimento equivalente en nuestra base curada local (con distinción crudo/cocido).
 */
export function matchCommonFoodByName(query: string): { item: CommonFoodItem; score: number } | null {
  const normQuery = normalizeFoodText(query)
  if (!normQuery || normQuery.length < 2) return null

  const queryTokens = normQuery.split(' ').filter((t) => t.length >= 2 && !['de', 'del', 'la', 'el', 'con', 'sin', 'al', 'en'].includes(t))
  if (queryTokens.length === 0) return null

  let best: { item: CommonFoodItem; score: number } | null = null

  for (const item of COMMON_FOODS_DATABASE) {
    const normName = normalizeFoodText(item.name)
    const normTags = (item.tags || []).map(normalizeFoodText)

    let score = 0
    if (normName === normQuery || normTags.includes(normQuery)) {
      score = 1.0
    } else if (normName.includes(normQuery)) {
      score = 0.85
    } else {
      const nameAndTagStr = `${normName} ${normTags.join(' ')}`
      let matched = 0
      for (const tok of queryTokens) {
        if (nameAndTagStr.includes(tok)) matched++
      }
      score = matched / queryTokens.length
      // Penalización leve si pide cocido/crudo opuesto
      if (normQuery.includes('cocid') && normName.includes('crud')) score -= 0.35
      if (normQuery.includes('crud') && normName.includes('cocid')) score -= 0.35
      if (normQuery.includes('plancha') && normName.includes('crud')) score -= 0.3
    }

    if (score >= 0.75 && (!best || score > best.score)) {
      best = { item, score }
    }
  }

  return best
}

/**
 * Resuelve en $0 y <5ms descripciones simples y exactas contra la base curada local
 * (ej. "150g pollo plancha + 200g arroz cocido", "2 huevos", "1 platano").
 * Si hay marcas comerciales, frases complejas o algún ítem desconocido, retorna null para delegar a Haiku.
 */
export function tryParseSimpleFoodsLocally(text: string): NaturalMealItem[] | null {
  const raw = text.trim()
  if (!raw || raw.length > 160) return null

  // Si menciona marcas comunes o palabras de receta compleja, delegar al LLM
  const brandOrComplexHints = /\b(hacendado|mercadona|dia|carrefour|lidl|alcampo|danone|alpro|bimbo|proteina|burger|pizza|bocadillo|ensalada|guiso|salsa)\b/i
  if (brandOrComplexHints.test(raw)) return null

  const clauses = raw
    .split(/\s*(?:\+|,|\n|\by\b)\s*/i)
    .map((c) => c.trim())
    .filter(Boolean)

  if (clauses.length === 0 || clauses.length > 6) return null

  const parsedItems: NaturalMealItem[] = []

  for (const clause of clauses) {
    // Formato 1: "150g pechuga de pollo" / "200 g arroz cocido" / "150ml leche"
    const weightMatch = clause.match(/^(\d+(?:[.,]\d+)?)\s*(g|gr|gramos|ml)\s+(?:de\s+)?(.+)$/i)
    // Formato 2: "2 huevos" / "1 platano" / "1 scoop proteina"
    const unitMatch = !weightMatch ? clause.match(/^(\d+(?:[.,]\d+)?)\s+(.+)$/i) : null

    let grams = 0
    let unitOrPortion: string | null = null
    let foodNameQuery = clause

    if (weightMatch) {
      grams = Math.round(parseFloat(weightMatch[1].replace(',', '.')))
      unitOrPortion = `${grams}${weightMatch[2].toLowerCase().startsWith('ml') ? 'ml' : 'g'}`
      foodNameQuery = weightMatch[3].trim()
    } else if (unitMatch) {
      const count = parseFloat(unitMatch[1].replace(',', '.'))
      foodNameQuery = unitMatch[2].trim()
      const matched = matchCommonFoodByName(foodNameQuery)
      if (!matched || count <= 0 || count > 12) return null
      grams = Math.round(count * matched.item.defaultServingG)
      unitOrPortion = `${count} x ${matched.item.defaultServingName}`
    } else {
      return null
    }

    if (grams <= 0 || grams > 2000) return null

    const matched = matchCommonFoodByName(foodNameQuery)
    if (!matched || matched.score < 0.8) return null

    const ratio = grams / 100
    parsedItems.push({
      name: matched.item.name,
      brand: null,
      unitOrPortion,
      grams,
      calories: Math.round(matched.item.calories * ratio),
      protein: Number((matched.item.protein * ratio).toFixed(1)),
      carbs: Number((matched.item.carbs * ratio).toFixed(1)),
      fat: Number((matched.item.fat * ratio).toFixed(1)),
      source: 'local_db',
    })
  }

  return parsedItems.length > 0 ? parsedItems : null
}

function scoreOpenFoodFactsCandidate(productName: string, productBrand: string, query: string, brand?: string | null): number {
  const normQ = normalizeFoodText(query)
  const normP = normalizeFoodText(productName)
  const qTokens = normQ.split(' ').filter((t) => t.length >= 2)
  if (qTokens.length === 0) return 0

  let matches = 0
  for (const tok of qTokens) {
    if (normP.includes(tok)) matches++
  }
  let score = matches / qTokens.length
  if (brand && normalizeFoodText(productBrand).includes(normalizeFoodText(brand))) {
    score += 0.25
  }
  // Penalizar resultados mucho más largos que suelen ser ultraprocesados compuestos ("X con salsa de Y")
  if (normP.length > normQ.length * 2.5) {
    score -= 0.2
  }
  return score
}

/**
 * Búsqueda de productos en Open Food Facts por nombre/marca (API abierta y oficial).
 * Filtra por similitud real de nombre y coherencia termodinámica Atwater para evitar productos corruptos.
 */
export async function searchOpenFoodFactsByName(
  query: string,
  brand?: string | null
): Promise<FoodProduct | null> {
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), 3500)

  try {
    const cleanQuery = query
      .replace(/\b\d+(?:[.,]\d+)?\s*(g|gr|gramos|kg|kilos|ml|l|litros|scoop|scoops|latas|pack|uds|unidades)\b/gi, '')
      .replace(/\s+/g, ' ')
      .trim()

    if (!cleanQuery || cleanQuery.length < 2) return null

    const searchQuery = brand ? `${cleanQuery} ${brand}` : cleanQuery
    const fields =
      'code,product_name,product_name_es,generic_name,generic_name_es,brands,brand_owner,nutriments,serving_size,serving_quantity,ingredients_text_es,nova_group'
    const url = `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(searchQuery)}&search_simple=1&action=process&json=1&page_size=6&fields=${fields}&lc=es&cc=es`

    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'CargaApp-FitnessTracker/1.0 (soporte@carga.app)',
      },
    })

    if (res.ok) {
      const json = await res.json()
      if (json.products && json.products.length > 0) {
        let bestCandidate: { product: FoodProduct; score: number } | null = null

        for (const p of json.products) {
          const nutriments = p.nutriments || {}
          let rawKcal =
            nutriments['energy-kcal_100g'] ??
            nutriments['energy-kcal_value'] ??
            nutriments['energy-kcal'] ??
            nutriments.energy_100g

          if (rawKcal && nutriments.energy_unit === 'kJ' && (!nutriments['energy-kcal_100g'] || rawKcal > 950)) {
            rawKcal = Math.round(Number(rawKcal) / KJ_TO_KCAL)
          }

          if (rawKcal === undefined || rawKcal === null) continue

          const calories = Math.round(Number(rawKcal) || 0)
          const protein = Number((nutriments.proteins_100g ?? nutriments.proteins_value ?? nutriments.proteins ?? 0).toFixed(1))
          const carbs = Number((nutriments.carbohydrates_100g ?? nutriments.carbohydrates_value ?? nutriments.carbohydrates ?? 0).toFixed(1))
          const fat = Number((nutriments.fat_100g ?? nutriments.fat_value ?? nutriments.fat ?? 0).toFixed(1))

          // Filtro termodinámico: descartar entradas corruptas de usuarios en OFF
          const thermo = validateMacroThermodynamics(calories, protein, carbs, fat)
          if (!thermo.isValid && calories > 20) continue

          const productName =
            p.product_name_es ||
            p.product_name ||
            p.generic_name_es ||
            p.generic_name ||
            ''

          if (!productName) continue
          const foundBrand = p.brands || p.brand_owner || brand || ''
          const score = scoreOpenFoodFactsCandidate(productName, foundBrand, cleanQuery, brand)
          if (score < 0.5) continue

          const parsedServingQuantity =
            Number(p.serving_quantity) ||
            parseFloat(String(p.serving_size || '').replace(',', '.')) ||
            100
          const parsedServingName = p.serving_size ? String(p.serving_size) : `${parsedServingQuantity}g`

          const product: FoodProduct = {
            id: p.code ? `off-${p.code}` : `off-search-${Date.now()}`,
            barcode: p.code || null,
            name: productName,
            brand: foundBrand || null,
            servingSizeG: parsedServingQuantity,
            servingName: parsedServingName,
            calories,
            energyKj: Math.round(calories * KJ_TO_KCAL),
            protein,
            carbs,
            fat,
            sugars: Number((nutriments.sugars_100g ?? 0).toFixed(1)),
            saturatedFat: Number((nutriments['saturated-fat_100g'] ?? 0).toFixed(1)),
            saltG: Number((nutriments.salt_100g ?? 0).toFixed(2)),
            fiber: Number((nutriments.fiber_100g ?? 0).toFixed(1)),
            sodiumMg: Math.round((nutriments.sodium_100g ?? 0) * 1000),
            ingredients: p.ingredients_text_es
              ? p.ingredients_text_es.split(',').map((s: string) => s.trim())
              : [],
            ultraProcessedScore: p.nova_group || 2,
            dataSource: 'openfoodfacts',
            sourceLabel: 'Open Food Facts (Oficial)',
          }

          if (!bestCandidate || score > bestCandidate.score) {
            bestCandidate = { product, score }
          }
        }

        if (bestCandidate) {
          return bestCandidate.product
        }
      }
    }
  } catch (err) {
    console.warn('[OpenFoodFacts] Error en búsqueda por texto:', err)
  } finally {
    clearTimeout(timeoutId)
  }
  return null
}

/**
 * Enriquecimiento seguro de comidas en lenguaje natural:
 * - Si el alimento NO tiene marca comercial, prioriza nuestra base curada local (frescos crudo/cocido)
 *   para evitar que Open Food Facts sobrescriba "pechuga de pollo" con un ultraprocesado empanado.
 * - Solo consulta Open Food Facts cuando el usuario especificó una marca comercial (Hacendado, DIA, Alpro, etc.).
 */
export async function enrichNaturalMealWithOpenFoodFacts(items: NaturalMealItem[]): Promise<NaturalMealItem[]> {
  if (!items || items.length === 0) return []

  const results = await Promise.allSettled(
    items.map(async (item) => {
      const grams = item.grams || 100
      const ratio = grams / 100

      // 1. Alimentos con marca explícita -> Open Food Facts validado
      if (item.brand && item.brand.trim().length >= 2) {
        try {
          const match = await searchOpenFoodFactsByName(item.name, item.brand)
          if (match && (match.calories > 0 || match.protein > 0 || match.carbs > 0)) {
            return {
              name: match.name,
              brand: match.brand || item.brand,
              unitOrPortion: item.unitOrPortion,
              grams,
              calories: Math.round(match.calories * ratio),
              protein: Number((match.protein * ratio).toFixed(1)),
              carbs: Number((match.carbs * ratio).toFixed(1)),
              fat: Number((match.fat * ratio).toFixed(1)),
              source: 'openfoodfacts' as const,
              barcode: match.barcode,
            }
          }
        } catch (err) {
          console.warn(`[Enrichment] Error al buscar marca ${item.brand}:`, err)
        }
      }

      // 2. Alimentos frescos/genéricos sin marca -> verificar base curada local primero
      const commonMatch = matchCommonFoodByName(item.name)
      if (commonMatch && commonMatch.score >= 0.85) {
        const c = commonMatch.item
        return {
          name: item.name,
          brand: null,
          unitOrPortion: item.unitOrPortion,
          grams,
          calories: Math.round(c.calories * ratio),
          protein: Number((c.protein * ratio).toFixed(1)),
          carbs: Number((c.carbs * ratio).toFixed(1)),
          fat: Number((c.fat * ratio).toFixed(1)),
          source: 'local_db' as const,
        }
      }

      // 3. Mantener estimación termodinámicamente consistente del LLM
      const atwater = Math.round((item.protein || 0) * 4 + (item.carbs || 0) * 4 + (item.fat || 0) * 9)
      const safeCalories =
        item.calories > 0 && Math.abs(item.calories - atwater) <= Math.max(40, atwater * 0.25)
          ? Math.round(item.calories)
          : atwater || Math.round(item.calories)

      return {
        ...item,
        calories: safeCalories,
        source: 'ai_estimate' as const,
      }
    })
  )

  return results.map((r, i) => (r.status === 'fulfilled' ? r.value : items[i]))
}
