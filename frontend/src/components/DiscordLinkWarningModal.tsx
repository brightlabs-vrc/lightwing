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
  const truncatedUrl = url.length > 72 ? `${url.slice(0, 69)}...` : url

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
        {truncatedUrl && (
          <div
            title={url}
            className="px-3 py-2 rounded bg-retro-bg border border-retro-border font-mono text-xs text-retro-muted truncate"
          >
            {truncatedUrl}
          </div>
        )}
        <p className="font-sans text-sm text-retro-text leading-relaxed">
          We recommend using the built-in <strong>Upload</strong> button so your {assetLabel} is
          hosted reliably. If you prefer an external link, use a stable image host such as{' '}
          <strong>Imgur</strong> (<code>i.imgur.com</code>), <strong>GitHub</strong>{' '}
          (<code>avatars.githubusercontent.com</code>), or <strong>Gravatar</strong>
          {expiring ? ', especially for banners and logos.' : '.'}
        </p>
        <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-retro-border">
          <PixelButton type="button" variant="outline" tone="cyan" size="sm" onClick={onCancel}>
            CANCEL &amp; CHANGE URL
          </PixelButton>
          <PixelButton type="button" variant="solid" tone="gold" size="sm" onClick={onProceed}>
            USE ANYWAY
          </PixelButton>
        </div>
      </PixelStack>
    </PixelModal>
  )
}
