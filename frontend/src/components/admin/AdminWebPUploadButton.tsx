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

let cachedUploadEnabledPromise: Promise<boolean> | null = null

function fetchUploadEnabled(): Promise<boolean> {
  if (!cachedUploadEnabledPromise) {
    cachedUploadEnabledPromise = getPublicUploadConfig()
      .then((cfg) => cfg.enabled)
      .catch(() => false)
  }
  return cachedUploadEnabledPromise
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
  const [phase, setPhase] = useState<'idle' | 'encoding' | 'uploading'>('idle')
  const [status, setStatus] = useState<{ text: string; isError: boolean } | null>(null)

  useEffect(() => {
    let cancelled = false
    fetchUploadEnabled().then((isEnabled) => {
      if (!cancelled) setEnabled(isEnabled)
    })
    return () => {
      cancelled = true
    }
  }, [])

  if (!enabled) {
    return null
  }

  const defaultLabel = 'Upload'
  const busy = phase !== 'idle'

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return

    setPhase('encoding')
    setStatus(null)
    try {
      const encoded = await encodeFileToLosslessWebP(file, WEBP_PRESETS[purpose])
      setPhase('uploading')
      const uploaded = await uploadImage({
        purpose,
        contentType: 'image/webp',
        dataBase64: encoded.base64,
      })
      onUploaded(uploaded.url)
      setStatus({
        text: `Uploaded ${encoded.width}×${encoded.height} lossless WebP (${Math.round(encoded.byteLength / 1024)} KB)`,
        isError: false,
      })
    } catch (err) {
      const msg = err instanceof Error ? err.message : `Failed to upload ${purpose}`
      if (onError) {
        onError(msg)
      } else {
        setStatus({ text: msg, isError: true })
      }
    } finally {
      setPhase('idle')
    }
  }

  const buttonText =
    phase === 'encoding'
      ? 'Encoding WebP...'
      : phase === 'uploading'
      ? 'Uploading...'
      : (label ?? defaultLabel)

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
        disabled={disabled || busy}
        onClick={() => inputRef.current?.click()}
      >
        {buttonText}
      </Button>
      {status && (
        <span
          style={{
            fontSize: '12px',
            color: status.isError
              ? 'var(--fgColor-danger, #d1242f)'
              : 'var(--fgColor-muted, #636c76)',
          }}
        >
          {status.text}
        </span>
      )}
    </div>
  )
}
