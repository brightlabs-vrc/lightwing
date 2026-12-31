import React, { useEffect, useRef, useState } from 'react'
import { PixelAlert, PixelButton, PixelModal, PixelStack } from '@pxlkit/ui-kit'
import { uploadImage } from '../lib/upload-api'
import { encodeFileToLosslessWebP, type EncodeLosslessWebPOptions } from '../lib/webp-encoder'

export type UploadModalPurpose = 'avatar' | 'logo' | 'banner'

const PURPOSE_TITLES: Record<UploadModalPurpose, string> = {
  avatar: 'UPLOAD AVATAR',
  logo: 'UPLOAD LOGO',
  banner: 'UPLOAD BANNER',
}

export interface ImageUploadModalProps {
  open: boolean
  purpose: UploadModalPurpose
  preset: EncodeLosslessWebPOptions
  onClose: () => void
  onUploaded: (url: string) => void
}

/**
 * Simplified @pxlkit/ui-kit upload dialog for public and management routes.
 * Optimizes images silently in the browser before uploading to the configured provider chain.
 */
export const ImageUploadModal: React.FC<ImageUploadModalProps> = ({
  open,
  purpose,
  preset,
  onClose,
  onUploaded,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)
  const [status, setStatus] = useState<'idle' | 'encoding' | 'uploading'>('idle')
  const [error, setError] = useState<string | null>(null)

  const isBusy = status !== 'idle'
  const dimensionsHint =
    preset.maxWidth && preset.maxHeight
      ? `PNG, JPEG, or WebP (max ${preset.maxWidth}×${preset.maxHeight}px)`
      : 'PNG, JPEG, or WebP'

  useEffect(() => {
    if (!selectedFile) {
      setPreviewUrl(null)
      return
    }
    const url = URL.createObjectURL(selectedFile)
    setPreviewUrl(url)
    return () => {
      URL.revokeObjectURL(url)
    }
  }, [selectedFile])

  useEffect(() => {
    if (!open) {
      setSelectedFile(null)
      setError(null)
      setDragging(false)
      setStatus('idle')
    }
  }, [open])

  const handleFile = (file: File | undefined) => {
    if (!file) return
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setError('Please choose a PNG, JPEG, or WebP image.')
      return
    }
    setError(null)
    setSelectedFile(file)
  }

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    setDragging(false)
    if (!isBusy) {
      handleFile(e.dataTransfer.files?.[0])
    }
  }

  const handleUpload = async () => {
    if (!selectedFile) return
    setStatus('encoding')
    setError(null)
    try {
      const encoded = await encodeFileToLosslessWebP(selectedFile, preset)
      setStatus('uploading')
      const result = await uploadImage({
        purpose,
        contentType: 'image/webp',
        dataBase64: encoded.base64,
      })
      onUploaded(result.url)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed. Please try again.')
    } finally {
      setStatus('idle')
    }
  }

  return (
    <PixelModal
      open={open}
      onClose={isBusy ? () => {} : onClose}
      title={PURPOSE_TITLES[purpose]}
    >
      <PixelStack gap={4}>
        {error && <PixelAlert tone="red" message={error} />}

        <div
          role="button"
          tabIndex={0}
          aria-label={`Drop or select a ${purpose} image to upload`}
          onClick={() => !isBusy && fileInputRef.current?.click()}
          onKeyDown={(e) => {
            if (!isBusy && (e.key === 'Enter' || e.key === ' ')) {
              e.preventDefault()
              fileInputRef.current?.click()
            }
          }}
          onDragOver={(e) => {
            e.preventDefault()
            if (!isBusy) setDragging(true)
          }}
          onDragLeave={(e) => {
            if (e.currentTarget.contains(e.relatedTarget as Node)) return
            setDragging(false)
          }}
          onDrop={handleDrop}
          className={`flex flex-col items-center justify-center gap-3 p-6 rounded border-2 border-dashed cursor-pointer transition-colors ${
            dragging
              ? 'border-retro-primary bg-retro-surface'
              : 'border-retro-border-strong bg-retro-bg hover:border-retro-cyan'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(e) => {
              handleFile(e.target.files?.[0])
              e.target.value = ''
            }}
          />

          {previewUrl ? (
            <img
              src={previewUrl}
              alt="Preview"
              className={
                purpose === 'avatar'
                  ? 'w-24 h-24 rounded-full border-2 border-retro-border object-cover'
                  : purpose === 'logo'
                    ? 'w-24 h-24 rounded border-2 border-retro-border object-contain bg-retro-surface'
                    : 'w-full max-h-40 rounded border-2 border-retro-border object-cover'
              }
            />
          ) : (
            <span className="font-pixel text-xs text-retro-muted uppercase">
              Drop an image here or click to browse
            </span>
          )}

          <span className="font-sans text-xs text-retro-muted">
            {selectedFile ? selectedFile.name : dimensionsHint}
          </span>
        </div>

        <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-retro-border">
          <PixelButton
            type="button"
            variant="ghost"
            tone="neutral"
            size="sm"
            disabled={isBusy}
            onClick={onClose}
          >
            CANCEL
          </PixelButton>
          <PixelButton
            type="button"
            variant="solid"
            tone="purple"
            size="sm"
            loading={isBusy}
            disabled={!selectedFile || isBusy}
            onClick={() => void handleUpload()}
          >
            {status === 'encoding'
              ? 'OPTIMIZING...'
              : status === 'uploading'
                ? 'UPLOADING...'
                : 'UPLOAD'}
          </PixelButton>
        </div>
      </PixelStack>
    </PixelModal>
  )
}
