import React, { useEffect, useRef, useState } from 'react'
import { Button } from '@primer/react'
import { getPublicUploadConfig, uploadImage } from '../../lib/upload-api'
import { encodeFileToLosslessWebP } from '../../lib/webp-encoder'
import { WEBP_PRESETS, type ImageUploadPurpose } from '../LosslessWebPUploadButton'

export interface AdminWebPUploadButtonProps {
  purpose: ImageUploadPurpose
  onUploaded: (url: string) => void
  onError?: (message: string) => void
  label?: string
  disabled?: boolean
}

/**
 * GitHub Primer upload button restricted to /admin/* routes.
 * Shares the same lazy-loaded @jsquash/webp lossless VP8L pipeline.
 */
export const AdminWebPUploadButton: React.FC<AdminWebPUploadButtonProps> = ({
  purpose,
  onUploaded,
  onError,
  label,
  disabled = false,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null)
  const [enabled, setEnabled] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [status, setStatus] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    getPublicUploadConfig()
      .then((cfg) => {
        if (!cancelled) setEnabled(cfg.enabled)
      })
      .catch(() => {
        if (!cancelled) setEnabled(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  if (!enabled) {
    return null
  }

  const defaultLabel =
    purpose === 'banner'
      ? 'Upload Banner (WebP)'
      : purpose === 'logo'
        ? 'Upload Logo (WebP)'
        : 'Upload Avatar (WebP)'

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return

    setUploading(true)
    setStatus(null)
    try {
      const encoded = await encodeFileToLosslessWebP(file, WEBP_PRESETS[purpose])
      const uploaded = await uploadImage({
        purpose,
        contentType: 'image/webp',
        dataBase64: encoded.base64,
      })
      onUploaded(uploaded.url)
      setStatus(`Uploaded ${encoded.width}×${encoded.height} lossless WebP (${Math.round(encoded.byteLength / 1024)} KB)`)
    } catch (err) {
      const msg = err instanceof Error ? err.message : `Failed to upload ${purpose}`
      if (onError) {
        onError(msg)
      } else {
        setStatus(msg)
      }
    } finally {
      setUploading(false)
    }
  }

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginTop: '6px' }}>
      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        style={{ display: 'none' }}
        onChange={(e) => void handleFileChange(e)}
      />
      <Button
        type="button"
        size="small"
        disabled={disabled || uploading}
        onClick={() => inputRef.current?.click()}
      >
        {uploading ? 'Encoding WebP...' : (label ?? defaultLabel)}
      </Button>
      {status && (
        <span style={{ fontSize: '12px', color: 'var(--fgColor-muted, #636c76)' }}>{status}</span>
      )}
    </div>
  )
}
