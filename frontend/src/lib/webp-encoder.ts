/**
 * Lazy-loaded true lossless WebP (VP8L) encoder backed by @jsquash/webp WASM.
 *
 * The WASM module is dynamically imported only when a user actually uploads an
 * image so normal page loads pay zero bundle overhead.
 */

export interface EncodeLosslessWebPOptions {
  maxWidth: number
  maxHeight: number
}

export interface EncodedWebPResult {
  blob: Blob
  base64: string
  width: number
  height: number
  byteLength: number
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer)
  const chunkSize = 0x8000
  let binary = ''
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize))
  }
  return btoa(binary)
}

function fitDimensions(
  srcWidth: number,
  srcHeight: number,
  maxWidth: number,
  maxHeight: number,
): { width: number; height: number } {
  if (srcWidth <= maxWidth && srcHeight <= maxHeight) {
    return { width: srcWidth, height: srcHeight }
  }
  const scale = Math.min(maxWidth / srcWidth, maxHeight / srcHeight)
  return {
    width: Math.max(1, Math.round(srcWidth * scale)),
    height: Math.max(1, Math.round(srcHeight * scale)),
  }
}

export async function encodeFileToLosslessWebP(
  file: File,
  options: EncodeLosslessWebPOptions,
): Promise<EncodedWebPResult> {
  const bitmap = await createImageBitmap(file)
  try {
    const { width, height } = fitDimensions(
      bitmap.width,
      bitmap.height,
      options.maxWidth,
      options.maxHeight,
    )

    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      throw new Error('Could not initialize 2D canvas context for WebP encoding.')
    }
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(bitmap, 0, 0, width, height)
    const imageData = ctx.getImageData(0, 0, width, height)

    // Lazy-load the WASM encoder only when uploading.
    const { encode } = await import('@jsquash/webp')
    const webpBuffer = await encode(imageData, {
      lossless: 1,
      quality: 100,
    })

    const blob = new Blob([webpBuffer], { type: 'image/webp' })
    const base64 = arrayBufferToBase64(webpBuffer)
    return {
      blob,
      base64,
      width,
      height,
      byteLength: webpBuffer.byteLength,
    }
  } finally {
    bitmap.close()
  }
}
