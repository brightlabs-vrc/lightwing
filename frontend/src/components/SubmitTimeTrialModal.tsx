import React, { useEffect, useMemo, useState } from 'react'
import { PixelAlert, PixelBadge, PixelButton, PixelModal, useToast } from '@pxlkit/ui-kit'
import { LosslessWebPUploadButton } from './LosslessWebPUploadButton'
import { DiscordLinkWarningModal } from './DiscordLinkWarningModal'
import { submitTimeTrial, type RacecourseView } from '../lib/timetrials-api'
import { parseTimeInputToMs } from '../lib/time-format'
import { isDiscordCdnUrl } from '../lib/image-urls'

export interface SubmitTimeTrialModalProps {
  open: boolean
  onClose: () => void
  racecourses: RacecourseView[]
  defaultCourseId?: string
  onSubmitted?: () => void
  suppressToast?: boolean
}

export const SubmitTimeTrialModal: React.FC<SubmitTimeTrialModalProps> = ({
  open,
  onClose,
  racecourses,
  defaultCourseId,
  onSubmitted,
  suppressToast = false,
}) => {
  const { toast } = useToast()
  const activeCourses = useMemo(() => racecourses.filter((c) => c.isActive), [racecourses])
  const [racecourseId, setRacecourseId] = useState(defaultCourseId || activeCourses[0]?.id || '')
  const [timeInput, setTimeInput] = useState('')
  const [evidenceUrl, setEvidenceUrl] = useState('')
  const [evidenceImageUrl, setEvidenceImageUrl] = useState('')
  const [notes, setNotes] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [previewFailed, setPreviewFailed] = useState(false)
  const [discordWarningOpen, setDiscordWarningOpen] = useState(false)

  useEffect(() => {
    if (open) {
      setRacecourseId(defaultCourseId || activeCourses[0]?.id || '')
      setTimeInput('')
      setEvidenceUrl('')
      setEvidenceImageUrl('')
      setNotes('')
      setError(null)
      setPreviewFailed(false)
      setDiscordWarningOpen(false)
    }
  }, [open, defaultCourseId, activeCourses])

  useEffect(() => {
    setPreviewFailed(false)
  }, [evidenceImageUrl])

  const parsedMs = parseTimeInputToMs(timeInput)
  const hasEvidence = evidenceUrl.trim().length > 0 || evidenceImageUrl.trim().length > 0
  const lockedCourse = racecourses.length === 1 ? racecourses[0] : activeCourses.length === 1 ? activeCourses[0] : null

  const performSubmit = async () => {
    if (!racecourseId || !parsedMs) return
    setSubmitting(true)
    setError(null)
    try {
      await submitTimeTrial({
        racecourseId,
        timeMs: parsedMs,
        evidenceUrl: evidenceUrl.trim() || undefined,
        evidenceImageUrl: evidenceImageUrl.trim() || undefined,
        notes: notes.trim(),
      })
      setTimeInput('')
      setEvidenceUrl('')
      setEvidenceImageUrl('')
      setNotes('')
      setPreviewFailed(false)
      if (!suppressToast) {
        toast({ tone: 'green', title: 'Run submitted for staff review!' })
      }
      onSubmitted?.()
      onClose()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Failed to submit time trial')
    } finally {
      setSubmitting(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    if (!racecourseId) {
      setError('Please select a racecourse.')
      return
    }
    if (!parsedMs) {
      setError('Please enter a valid finish time (e.g. 2:22.418 or 58.104).')
      return
    }
    if (!hasEvidence) {
      setError('Please provide at least one form of evidence: a screenshot or a video URL (you can submit both).')
      return
    }
    if (isDiscordCdnUrl(evidenceImageUrl)) {
      setDiscordWarningOpen(true)
      return
    }

    await performSubmit()
  }

  return (
    <>
      <PixelModal open={open} onClose={onClose} title="SUBMIT TIME TRIAL">
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 font-sans text-sm">
          {error && <PixelAlert tone="pink" message={error} />}

          <div>
            <label className="block font-pixel text-[10px] text-retro-muted uppercase mb-1">
              RACECOURSE *
            </label>
            {lockedCourse ? (
              <div className="w-full px-3 py-2 bg-retro-bg/70 border-2 border-retro-border rounded flex items-center justify-between gap-2">
                <span className="font-pixel text-xs font-bold text-retro-text truncate">
                  {lockedCourse.name}
                </span>
                <PixelBadge tone={lockedCourse.trackType.toLowerCase() === 'dirt' ? 'gold' : 'green'}>
                  {lockedCourse.trackType.toUpperCase()} • {lockedCourse.distanceMeters}M
                </PixelBadge>
              </div>
            ) : (
              <select
                value={racecourseId}
                onChange={(e) => setRacecourseId(e.target.value)}
                required
                className="w-full px-3 py-2 bg-retro-bg border-2 border-retro-border rounded text-sm text-retro-text focus:outline-none focus:border-retro-primary"
              >
                {activeCourses.length === 0 ? (
                  <option value="">No active racecourses available</option>
                ) : (
                  activeCourses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.distanceMeters}m • {c.trackType})
                    </option>
                  ))
                )}
              </select>
            )}
          </div>

          <div>
            <label className="block font-pixel text-[10px] text-retro-muted uppercase mb-1">
              FINISH TIME (MM:SS.MMM) *
            </label>
            <input
              type="text"
              value={timeInput}
              onChange={(e) => setTimeInput(e.target.value)}
              placeholder="e.g. 2:22.418 or 58.104"
              required
              className="w-full px-3 py-2 bg-retro-bg border-2 border-retro-border rounded font-mono text-sm text-retro-text focus:outline-none focus:border-retro-primary"
            />
            {timeInput.trim() && (
              <div className="mt-1 text-[11px] font-mono">
                {parsedMs ? (
                  <span className="text-retro-green">Valid time ({parsedMs.toLocaleString()} ms)</span>
                ) : (
                  <span className="text-red-600">Expected format: m:ss.mmm (e.g. 2:22.418)</span>
                )}
              </div>
            )}
          </div>

          <div className="p-3 rounded border border-retro-border bg-retro-bg/50 space-y-3">
            <div className="font-pixel text-[10px] text-retro-cyan uppercase">
              EVIDENCE (SCREENSHOT OR VIDEO REQUIRED — BOTH ALLOWED)
            </div>

            <div>
              <label className="block font-pixel text-[10px] text-retro-muted uppercase mb-1">
                VIDEO URL
              </label>
              <input
                type="url"
                value={evidenceUrl}
                onChange={(e) => setEvidenceUrl(e.target.value)}
                placeholder="https://youtu.be/... or Streamable / Medal / Twitch clip"
                className="w-full px-3 py-1.5 bg-retro-bg border-2 border-retro-border rounded text-xs text-retro-text focus:outline-none focus:border-retro-primary"
              />
            </div>

            <div>
              <label className="block font-pixel text-[10px] text-retro-muted uppercase mb-1">
                SCREENSHOT IMAGE
              </label>
              <div className="flex items-center gap-2 flex-wrap">
                <input
                  type="url"
                  value={evidenceImageUrl}
                  onChange={(e) => setEvidenceImageUrl(e.target.value)}
                  placeholder="Paste image URL or upload below..."
                  className="flex-1 min-w-[180px] px-3 py-1.5 bg-retro-bg border-2 border-retro-border rounded text-xs text-retro-text focus:outline-none focus:border-retro-primary"
                />
                <LosslessWebPUploadButton
                  purpose="banner"
                  label="UPLOAD"
                  onUploaded={(url) => setEvidenceImageUrl(url)}
                />
              </div>
              {evidenceImageUrl.trim() && (
                previewFailed ? (
                  <div className="mt-2 p-2.5 rounded border border-retro-border bg-retro-bg text-xs text-retro-muted">
                    Could not load screenshot preview. Double-check the URL before submitting.
                  </div>
                ) : (
                  <img
                    src={evidenceImageUrl}
                    alt="Uploaded evidence preview"
                    onError={() => setPreviewFailed(true)}
                    className="mt-2 max-h-36 rounded border border-retro-border object-contain bg-black/80"
                  />
                )
              )}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block font-pixel text-[10px] text-retro-muted uppercase">
                NOTES (OPTIONAL)
              </label>
              <span className="font-mono text-[10px] text-retro-muted">{notes.length}/500</span>
            </div>
            <textarea
              rows={2}
              maxLength={500}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional notes (e.g. avatar/build, track conditions)..."
              className="w-full px-3 py-1.5 bg-retro-bg border-2 border-retro-border rounded text-xs text-retro-text focus:outline-none focus:border-retro-primary"
            />
          </div>

          <p className="text-[11px] text-retro-muted">
            Limited to <strong>1 submission every 6 hours</strong>. Your run will enter the <strong>Staff Approval Queue</strong> and appear on the public leaderboard once verified by an Event or Site Admin.
          </p>

          <div className="flex justify-end gap-2 pt-2 border-t border-retro-border">
            <PixelButton type="button" variant="ghost" tone="neutral" size="sm" onClick={onClose}>
              CANCEL
            </PixelButton>
            <PixelButton
              type="submit"
              variant="solid"
              tone="purple"
              size="sm"
              disabled={submitting || activeCourses.length === 0}
            >
              {submitting ? 'SUBMITTING...' : 'SUBMIT FOR REVIEW'}
            </PixelButton>
          </div>
        </form>
      </PixelModal>

      <DiscordLinkWarningModal
        open={discordWarningOpen}
        url={evidenceImageUrl}
        assetLabel="evidence screenshot"
        onCancel={() => setDiscordWarningOpen(false)}
        onProceed={() => {
          setDiscordWarningOpen(false)
          void performSubmit()
        }}
      />
    </>
  )
}
