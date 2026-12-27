/**
 * Formats integer milliseconds as "m:ss.mmm" (e.g. 142418 -> "2:22.418").
 */
export function formatTimeMs(ms: number): string {
  const safe = Math.max(0, Math.round(ms))
  const minutes = Math.floor(safe / 60000)
  const seconds = Math.floor((safe % 60000) / 1000)
  const millis = safe % 1000
  return `${minutes}:${String(seconds).padStart(2, '0')}.${String(millis).padStart(3, '0')}`
}

/**
 * Formats a positive or signed delta in milliseconds (e.g. 472 -> "+0.472s", -120 -> "-0.120s").
 */
export function formatDeltaMs(deltaMs: number): string {
  if (deltaMs === 0) return '—'
  const sign = deltaMs > 0 ? '+' : '-'
  const abs = Math.abs(deltaMs)
  if (abs >= 60000) {
    return `${sign}${formatTimeMs(abs)}`
  }
  return `${sign}${(abs / 1000).toFixed(3)}s`
}

/**
 * Parses a user-entered time string (e.g. "2:22.418", "1:58.4", "58.104") into integer ms.
 * Returns null if invalid.
 */
export function parseTimeInputToMs(raw: string): number | null {
  const s = raw.trim()
  if (!s) return null

  let minutes = 0
  let secPart = s
  if (s.includes(':')) {
    const parts = s.split(':')
    if (parts.length !== 2) return null
    const m = Number(parts[0].trim())
    if (!Number.isInteger(m) || m < 0 || m > 599) return null
    minutes = m
    secPart = parts[1].trim()
  }

  let seconds = 0
  let millis = 0
  if (secPart.includes('.')) {
    const dotParts = secPart.split('.')
    if (dotParts.length !== 2) return null
    const sec = Number(dotParts[0])
    if (!Number.isInteger(sec) || sec < 0 || (minutes > 0 && sec >= 60)) return null
    const frac = dotParts[1]
    if (!/^\d{1,3}$/.test(frac)) return null
    seconds = sec
    millis = Number(frac.padEnd(3, '0'))
  } else {
    const sec = Number(secPart)
    if (!Number.isInteger(sec) || sec < 0 || (minutes > 0 && sec >= 60)) return null
    seconds = sec
  }

  const total = minutes * 60000 + seconds * 1000 + millis
  return total > 0 ? total : null
}

/**
 * Extracts an embeddable iframe URL for common video hosts (YouTube, Streamable).
 * Returns null for non-embeddable links (which should render as external links).
 */
export function getVideoEmbedUrl(rawUrl?: string | null): string | null {
  if (!rawUrl) return null
  try {
    const u = new URL(rawUrl)
    const host = u.hostname.replace(/^www\./, '').toLowerCase()
    if (host === 'youtube.com' || host === 'm.youtube.com') {
      const v = u.searchParams.get('v')
      if (v) return `https://www.youtube.com/embed/${encodeURIComponent(v)}`
      const shortsMatch = u.pathname.match(/^\/shorts\/([A-Za-z0-9_-]+)/)
      if (shortsMatch) return `https://www.youtube.com/embed/${encodeURIComponent(shortsMatch[1])}`
    }
    if (host === 'youtu.be') {
      const id = u.pathname.replace(/^\//, '').split('/')[0]
      if (id) return `https://www.youtube.com/embed/${encodeURIComponent(id)}`
    }
    if (host === 'streamable.com') {
      const id = u.pathname.replace(/^\//, '').split('/')[0]
      if (id && id !== 'e') return `https://streamable.com/e/${encodeURIComponent(id)}`
    }
  } catch {
    return null
  }
  return null
}
