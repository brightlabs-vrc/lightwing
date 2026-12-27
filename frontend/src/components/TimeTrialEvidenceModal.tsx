import React from 'react'
import { PixelBadge, PixelButton, PixelModal } from '@pxlkit/ui-kit'
import { getVideoEmbedUrl } from '../lib/time-format'
import { formatLocalDateTime } from '../lib/datetime'

export interface EvidenceModalData {
  runnerName: string
  timeFormatted: string
  courseName?: string
  evidenceUrl?: string | null
  evidenceImageUrl?: string | null
  notes?: string
  reviewedByName?: string | null
  reviewedBySlug?: string | null
  reviewedAt?: string | null
}

export interface TimeTrialEvidenceModalProps {
  open: boolean
  onClose: () => void
  data: EvidenceModalData | null
}

export const TimeTrialEvidenceModal: React.FC<TimeTrialEvidenceModalProps> = ({
  open,
  onClose,
  data,
}) => {
  if (!data) return null
  const embedUrl = getVideoEmbedUrl(data.evidenceUrl)

  return (
    <PixelModal open={open} onClose={onClose} title="VERIFIED RUN EVIDENCE">
      <div className="space-y-4 font-sans text-sm">
        <div className="flex items-center justify-between gap-2 flex-wrap pb-2 border-b border-retro-border">
          <div>
            <div className="font-pixel text-sm font-bold text-retro-text">{data.runnerName}</div>
            {data.courseName && (
              <div className="text-xs text-retro-muted">{data.courseName}</div>
            )}
          </div>
          <div className="flex items-center gap-2">
            <span className="font-mono text-base font-bold text-retro-gold">{data.timeFormatted}</span>
            <PixelBadge tone="green">✓ VERIFIED</PixelBadge>
          </div>
        </div>

        {embedUrl && (
          <div className="rounded overflow-hidden border border-retro-border bg-black">
            <iframe
              src={embedUrl}
              title={`Video evidence for ${data.runnerName}`}
              className="w-full aspect-video border-0"
              allowFullScreen
            />
          </div>
        )}

        {data.evidenceUrl && (
          <div className="flex items-center justify-between gap-2 p-2.5 rounded bg-retro-bg border border-retro-border text-xs">
            <span className="text-retro-muted truncate">{data.evidenceUrl}</span>
            <PixelButton asChild variant="ghost" tone="purple" size="sm">
              <a href={data.evidenceUrl} target="_blank" rel="noopener noreferrer">
                OPEN VIDEO ↗
              </a>
            </PixelButton>
          </div>
        )}

        {data.evidenceImageUrl && (
          <div className="space-y-1.5">
            <a href={data.evidenceImageUrl} target="_blank" rel="noopener noreferrer" className="block">
              <img
                src={data.evidenceImageUrl}
                alt={`Screenshot proof by ${data.runnerName}`}
                className="w-full max-h-80 object-contain rounded border border-retro-border bg-black/90"
              />
            </a>
          </div>
        )}

        {data.notes && (
          <div className="p-2.5 rounded bg-retro-bg/60 border border-retro-border text-xs text-retro-text">
            <span className="font-pixel text-[10px] text-retro-muted uppercase block mb-1">RUNNER NOTES</span>
            {data.notes}
          </div>
        )}

        <div className="text-[11px] text-retro-muted flex items-center justify-between flex-wrap gap-2 pt-2 border-t border-retro-border">
          <span>
            {data.reviewedByName
              ? `Verified by ${data.reviewedByName}${data.reviewedBySlug ? ` (@${data.reviewedBySlug})` : ''}`
              : 'Staff verified'}
          </span>
          {data.reviewedAt && <span>{formatLocalDateTime(data.reviewedAt)}</span>}
        </div>
      </div>
    </PixelModal>
  )
}
