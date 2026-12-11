import React from 'react'
import { ShieldCheck } from 'lucide-react'
import { PixelBadge } from '@pxlkit/ui-kit'

interface StaffIconProps {
  className?: string
  size?: number
}

/**
 * Distinguishable Staff shield icon for SITE_ADMIN users on public/pxlkit surfaces.
 */
export const StaffIcon: React.FC<StaffIconProps> = ({ className = '', size = 14 }) => (
  <span
    title="UmaKeiba Staff"
    aria-label="Staff"
    className={`inline-flex items-center justify-center text-pink-500 shrink-0 ${className}`.trim()}
  >
    <ShieldCheck size={size} strokeWidth={2.4} aria-hidden="true" />
  </span>
)

/**
 * Public Staff badge (replacing "SITE ADMIN") with a distinguishable staff icon.
 */
export const StaffBadge: React.FC = () => (
  <PixelBadge tone="pink">
    <span className="inline-flex items-center gap-1">
      <ShieldCheck size={12} strokeWidth={2.5} aria-hidden="true" />
      <span>Staff</span>
    </span>
  </PixelBadge>
)
