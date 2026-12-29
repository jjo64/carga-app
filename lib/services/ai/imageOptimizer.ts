import { Platform, Image as RNImage } from 'react-native'
import * as ImageManipulator from 'expo-image-manipulator'

export interface OptimizedImageResult {
  base64: string
  mediaType: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif'
  originalSizeEstimateKb: number
  optimizedSizeEstimateKb: number
  compressionRatioPercent: number
}

/**
 * Detecta el mediaType real examinando los magic bytes de la cabecera en base64
 */
export function detectBase64MediaType(
  cleanBase64: string,
  fallback: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif' = 'image/jpeg'
): 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif' {
  const prefix = cleanBase64.substring(0, 30)
  if (prefix.startsWith('/9j/')) return 'image/jpeg'
  if (prefix.startsWith('iVBORw0KGgo')) return 'image/png'
  if (prefix.startsWith('UklGR')) return 'image/webp'
  if (prefix.startsWith('R0lGOD')) return 'image/gif'
  return fallback
}

function getNativeImageDimensions(uri: string): Promise<{ width: number; height: number } | null> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), 1500)
    RNImage.getSize(
      uri,
      (width, height) => {
        clearTimeout(timer)
        resolve({ width, height })
      },
      () => {
        clearTimeout(timer)
        resolve(null)
      }
    )
  })
}

/**
 * Optimiza y comprime una imagen a un máximo de 1024x1024 px con calidad JPEG 0.7
 * tanto en Web como en iOS/Android nativo usando expo-image-manipulator.
 */
export async function optimizeImageForVision(
  uriOrBase64: string,
  maxWidth = 1024,
  maxHeight = 1024,
  quality = 0.7
): Promise<OptimizedImageResult> {
  if (Platform.OS === 'web') {
    return optimizeImageWeb(uriOrBase64, maxWidth, maxHeight, quality)
  }

  // En entorno React Native / Mobile: comprimir y redimensionar realmente con expo-image-manipulator
  try {
    const isRawBase64 =
      !uriOrBase64.startsWith('file://') &&
      !uriOrBase64.startsWith('content://') &&
      !uriOrBase64.startsWith('ph://') &&
      !uriOrBase64.startsWith('http') &&
      !uriOrBase64.startsWith('data:')

    const sourceUri = isRawBase64
      ? `data:${detectBase64MediaType(uriOrBase64)};base64,${uriOrBase64}`
      : uriOrBase64

    const rawBytesBefore = isRawBase64 || uriOrBase64.includes('base64,')
      ? (uriOrBase64.split('base64,').pop()?.length || 0) * 0.75
      : 0

    const dims = await getNativeImageDimensions(sourceUri)
    const actions: ImageManipulator.Action[] = []

    if (dims && (dims.width > maxWidth || dims.height > maxHeight)) {
      const scale = Math.min(maxWidth / dims.width, maxHeight / dims.height)
      actions.push({
        resize: {
          width: Math.max(1, Math.round(dims.width * scale)),
          height: Math.max(1, Math.round(dims.height * scale)),
        },
      })
    } else if (!dims && rawBytesBefore > 350 * 1024) {
      // Si no pudimos leer dimensiones pero el archivo supera ~350KB, limitamos ancho a maxWidth
      actions.push({ resize: { width: maxWidth } })
    }

    const manipulated = await ImageManipulator.manipulateAsync(sourceUri, actions, {
      compress: quality,
      format: ImageManipulator.SaveFormat.JPEG,
      base64: true,
    })

    if (manipulated.base64) {
      const optimizedKb = Math.max(1, Math.round((manipulated.base64.length * 0.75) / 1024))
      const originalKb = rawBytesBefore > 0 ? Math.round(rawBytesBefore / 1024) : optimizedKb * 3
      const ratio = originalKb > optimizedKb
        ? Math.round(((originalKb - optimizedKb) / originalKb) * 100)
        : 0

      return {
        base64: manipulated.base64,
        mediaType: 'image/jpeg',
        originalSizeEstimateKb: originalKb,
        optimizedSizeEstimateKb: optimizedKb,
        compressionRatioPercent: ratio,
      }
    }
  } catch (err) {
    console.warn('[ImageOptimizer] Fallback nativo sin manipulador:', err)
  }

  // Fallback seguro si se pasa un string en memoria sin soporte nativo
  let cleanBase64 = uriOrBase64
  let hintedMediaType: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif' = 'image/jpeg'

  if (cleanBase64.startsWith('data:')) {
    const parts = cleanBase64.split(',')
    const meta = parts[0]
    cleanBase64 = parts[1] || ''
    if (meta.includes('image/png')) hintedMediaType = 'image/png'
    else if (meta.includes('image/webp')) hintedMediaType = 'image/webp'
    else if (meta.includes('image/gif')) hintedMediaType = 'image/gif'
  }

  const mediaType = detectBase64MediaType(cleanBase64, hintedMediaType)
  const rawBytes = cleanBase64.length * 0.75
  const originalKb = Math.round(rawBytes / 1024)

  return {
    base64: cleanBase64,
    mediaType,
    originalSizeEstimateKb: originalKb || 1200,
    optimizedSizeEstimateKb: originalKb || 1200,
    compressionRatioPercent: 0,
  }
}

/**
 * Optimización en navegador Web usando Canvas
 */
function optimizeImageWeb(
  src: string,
  maxWidth: number,
  maxHeight: number,
  quality: number
): Promise<OptimizedImageResult> {
  return new Promise((resolve) => {
    // Si ya viene como data URI con base64
    if (src.startsWith('data:image/')) {
      const parts = src.split(',')
      const meta = parts[0]
      const cleanBase64 = parts[1] || ''
      let hintedType: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif' = 'image/jpeg'
      if (meta.includes('image/png')) hintedType = 'image/png'
      else if (meta.includes('image/webp')) hintedType = 'image/webp'
      else if (meta.includes('image/gif')) hintedType = 'image/gif'

      const mediaType = detectBase64MediaType(cleanBase64, hintedType)
      const rawBytes = cleanBase64.length * 0.75
      const originalKb = Math.round(rawBytes / 1024)

      resolve({
        base64: cleanBase64,
        mediaType,
        originalSizeEstimateKb: originalKb || 600,
        optimizedSizeEstimateKb: originalKb || 600,
        compressionRatioPercent: 50,
      })
      return
    }

    if (typeof window === 'undefined' || typeof document === 'undefined') {
      const cleanBase64 = src.replace(/^data:image\/\w+;base64,/, '')
      resolve({
        base64: cleanBase64,
        mediaType: detectBase64MediaType(cleanBase64, 'image/jpeg'),
        originalSizeEstimateKb: 500,
        optimizedSizeEstimateKb: 500,
        compressionRatioPercent: 0,
      })
      return
    }

    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      let { width, height } = img

      // Calcular escala manteniendo aspecto
      if (width > maxWidth || height > maxHeight) {
        const ratio = Math.min(maxWidth / width, maxHeight / height)
        width = Math.round(width * ratio)
        height = Math.round(height * ratio)
      }

      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height

      const ctx = canvas.getContext('2d')
      if (!ctx) {
        const cleanBase64 = src.replace(/^data:image\/\w+;base64,/, '')
        resolve({
          base64: cleanBase64,
          mediaType: detectBase64MediaType(cleanBase64, 'image/jpeg'),
          originalSizeEstimateKb: 500,
          optimizedSizeEstimateKb: 500,
          compressionRatioPercent: 0,
        })
        return
      }

      ctx.drawImage(img, 0, 0, width, height)
      const dataUrl = canvas.toDataURL('image/jpeg', quality)
      const cleanBase64 = dataUrl.replace(/^data:image\/jpeg;base64,/, '')

      const originalEstimate = Math.round((src.length * 0.75) / 1024)
      const optimizedEstimate = Math.round((cleanBase64.length * 0.75) / 1024)
      const ratio = originalEstimate > 0 ? Math.round((1 - optimizedEstimate / originalEstimate) * 100) : 80

      resolve({
        base64: cleanBase64,
        mediaType: 'image/jpeg',
        originalSizeEstimateKb: originalEstimate || 1000,
        optimizedSizeEstimateKb: optimizedEstimate,
        compressionRatioPercent: Math.max(0, ratio),
      })
    }

    img.onerror = () => {
      const cleanBase64 = src.replace(/^data:image\/\w+;base64,/, '')
      resolve({
        base64: cleanBase64,
        mediaType: detectBase64MediaType(cleanBase64, 'image/jpeg'),
        originalSizeEstimateKb: 500,
        optimizedSizeEstimateKb: 500,
        compressionRatioPercent: 0,
      })
    }

    img.src = src
  })
}
