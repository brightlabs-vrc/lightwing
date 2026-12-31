import React from 'react'
import { Dialog, Flash } from '@primer/react'
import { isExpiringDiscordUrl } from '../../lib/image-urls'

export interface DiscordLinkWarningDialogProps {
  open: boolean
  url: string
  assetLabel?: string
  onCancel: () => void
  onProceed: () => void
}

/**
 * GitHub Primer warning dialog restricted to /admin/* routes.
 */
export const DiscordLinkWarningDialog: React.FC<DiscordLinkWarningDialogProps> = ({
  open,
  url,
  assetLabel = 'image',
  onCancel,
  onProceed,
}) => {
  if (!open) return null
  const expiring = isExpiringDiscordUrl(url)

  return (
    <Dialog
      title="Discord link may expire"
      onClose={onCancel}
      footerButtons={[
        { buttonType: 'default', content: 'Cancel & change URL', onClick: onCancel },
        { buttonType: 'danger', content: 'Use anyway', onClick: onProceed },
      ]}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <Flash variant="warning">
          {expiring
            ? 'This Discord attachment URL includes an expiring signature and will stop loading soon.'
            : `Discord CDN links can expire or rotate over time, leaving a broken ${assetLabel}.`}
        </Flash>
        <p style={{ margin: 0, fontSize: '14px', lineHeight: 1.5 }}>
          We recommend using Lightwing&apos;s built-in <strong>Upload</strong> button right below the
          input to host a permanent lossless WebP image. Alternatively, use a stable host such as{' '}
          <strong>GitHub</strong> (<code>avatars.githubusercontent.com</code>) or{' '}
          <strong>Gravatar</strong> — especially for banners and logos.
        </p>
      </div>
    </Dialog>
  )
}
