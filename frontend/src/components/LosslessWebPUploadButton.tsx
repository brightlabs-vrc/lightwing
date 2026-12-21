import React, { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { PixelButton, useToast } from '@pxlkit/ui-kit'
import { getPublicUploadConfig } from '../lib/upload-api'
import { type EncodeLosslessWebPOptions } from '../lib/webp-encoder'
import { ImageUploadModal } from './ImageUploadModal'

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
 * Simplified @pxlkit/ui-kit upload button that opens ImageUploadModal.
 */
export const LosslessWebPUploadButton: React.FC<LosslessWebPUploadButtonProps> = ({
  purpose,
  onUploaded,
  label = 'UPLOAD',
  disabled = false,
}) => {
  const { toast } = useToast()
  const [open, setOpen] = useState(false)

  const { data: uploadConfig } = useQuery({
    queryKey: ['public-upload-config'],
    queryFn: getPublicUploadConfig,
    staleTime: 60_000,
  })

  if (!uploadConfig?.enabled) {
    return null
  }

  return (
    <>
      <PixelButton
        type="button"
        variant="solid"
        tone="purple"
        size="sm"
        disabled={disabled}
        onClick={() => setOpen(true)}
      >
        {label}
      </PixelButton>
      <ImageUploadModal
        open={open}
        purpose={purpose}
        preset={WEBP_PRESETS[purpose]}
        onClose={() => setOpen(false)}
        onUploaded={(url) => {
          onUploaded(url)
          toast({ tone: 'green', title: 'Uploaded! Save to apply changes.' })
        }}
      />
    </>
  )
}
