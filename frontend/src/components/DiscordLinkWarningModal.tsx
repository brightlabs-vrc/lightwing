import React from 'react'
import { PixelAlert, PixelButton, PixelModal, PixelStack } from '@pxlkit/ui-kit'
import { isExpiringDiscordUrl } from '../lib/image-urls'

export interface DiscordLinkWarningModalProps {
  open: boolean
  url: string
  /** Human-readable asset type shown in the warning copy (e.g. "banner", "logo", "avatar"). */
  assetLabel?: string
  onCancel: () => void
  onProceed: () => void
}

export const DiscordLinkWarningModal: React.FC<DiscordLinkWarningModalProps> = ({
  open,
  url,
  assetLabel = 'image',
  onCancel,
  onProceed,
}) => {
  const expiring = isExpiringDiscordUrl(url)

  return (
    <PixelModal
      open={open}
      onClose={onCancel}
      title="DISCORD LINK WARNING"
    >
      <PixelStack gap={4}>
        <PixelAlert
          tone="gold"
          message={
            expiring
              ? `This Discord attachment link contains an expiring signature and will stop loading soon.`
              : `Discord CDN links can expire or rotate over time, leaving a broken ${assetLabel}.`
          }
        />
        <p className="font-sans text-sm text-retro-text leading-relaxed">
          We strongly recommend hosting {assetLabel}s on a stable image host such as{' '}
          <strong>Imgur</strong> (<code>i.imgur.com</code>), <strong>GitHub</strong>{' '}
          (<code>avatars.githubusercontent.com</code>), or <strong>Gravatar</strong>
          {expiring ? ', especially for banners and logos.' : '.'}
        </p>
        <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-retro-border">
          <PixelButton variant="outline" tone="cyan" size="sm" onClick={onCancel}>
            CANCEL &amp; CHANGE URL
          </PixelButton>
          <PixelButton variant="solid" tone="gold" size="sm" onClick={onProceed}>
            USE ANYWAY
          </PixelButton>
        </div>
      </PixelStack>
    </PixelModal>
  )
}
