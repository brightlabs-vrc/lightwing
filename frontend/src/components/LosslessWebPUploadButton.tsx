import React, { useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { PixelButton, useToast } from '@pxlkit/ui-kit'
import { getPublicUploadConfig, uploadImage } from '../lib/upload-api'
import { encodeFileToLosslessWebP, type EncodeLosslessWebPOptions } from '../lib/webp-encoder'

export type ImageUploadPurpose = 'avatar' | 'logo' | 'banner'

export const WEBP_PRESETS: Record<ImageUploadPurpose, EncodeLosslessWebPOptions> = {
  avatar: { maxWidth: 256, maxHeight: 256 },
  logo: { maxWidth: 512, maxHeight: 512 },
  banner: { maxWidth: 1600, maxHeight: 900 },
}

export interface LosslessWebPUploadButtonProps {
  purpose: ImageUploadPurpose
  onUploaded: (url: string) => void
  label?: string
  disabled?: boolean
}

/**
 * Reusable @pxlkit/ui-kit upload button that lazy-loads @jsquash/webp WASM,
 * resizes the image to the preset bounds, encodes true lossless VP8L WebP, and
 * uploads it to the active site-configured CDN/provider.
 */
export const LosslessWebPUploadButton: React.FC<LosslessWebPUploadButtonProps> = ({
  purpose,
  onUploaded,
  label,
  disabled = false,
}) => {
  const { toast } = useToast()
  const inputRef = useRef<HTMLInputElement | null>(null)
  const [uploading, setUploading] = useState(false)

  const { data: uploadConfig } = useQuery({
    queryKey: ['public-upload-config'],
    queryFn: getPublicUploadConfig,
    staleTime: 60_000,
  })

  if (!uploadConfig?.enabled) {
    return null
  }

  const defaultLabel =
    purpose === 'banner'
      ? 'UPLOAD BANNER (WEBP)'
      : purpose === 'logo'
        ? 'UPLOAD LOGO (WEBP)'
        : 'UPLOAD LOSSLESS WEBP'

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return

    setUploading(true)
    try {
      const encoded = await encodeFileToLosslessWebP(file, WEBP_PRESETS[purpose])
      const uploaded = await uploadImage({
        purpose,
        contentType: 'image/webp',
        dataBase64: encoded.base64,
      })
      onUploaded(uploaded.url)
      toast({
        tone: 'green',
        title: `Optimized lossless WebP (${encoded.width}×${encoded.height}, ${Math.round(encoded.byteLength / 1024)} KB) — save to apply.`,
      })
    } catch (err) {
      toast({
        tone: 'red',
        title: err instanceof Error ? err.message : `Failed to upload ${purpose}`,
      })
    } finally {
      setUploading(false)
    }
  }

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => void handleFileChange(e)}
      />
      <PixelButton
        type="button"
        variant="outline"
        tone="purple"
        size="sm"
        loading={uploading}
        disabled={disabled || uploading}
        onClick={() => inputRef.current?.click()}
      >
        {uploading ? 'ENCODING WEBP...' : (label ?? defaultLabel)}
      </PixelButton>
    </>
  )
}
