const DISCORD_CDN_HOSTS = new Set([
  'cdn.discordapp.com',
  'media.discordapp.net',
  'images-ext-1.discordapp.net',
  'images-ext-2.discordapp.net',
])

export function isDiscordCdnUrl(raw: string | null | undefined): boolean {
  if (!raw) return false
  try {
    const parsed = new URL(raw.trim())
    return DISCORD_CDN_HOSTS.has(parsed.hostname.toLowerCase())
  } catch {
    return false
  }
}

/**
 * Flags Discord attachment / proxied links that carry expiring signatures
 * (e.g. ?ex=&is=&hm= or /attachments/), which reliably stop loading over time.
 */
export function isExpiringDiscordUrl(raw: string | null | undefined): boolean {
  if (!isDiscordCdnUrl(raw)) return false
  try {
    const u = new URL(raw!.trim())
    return (
      u.pathname.includes('/attachments/') ||
      u.pathname.includes('/ephemeral-attachments/') ||
      u.hostname.toLowerCase() === 'media.discordapp.net' ||
      u.searchParams.has('ex')
    )
  } catch {
    return false
  }
}

export const RECOMMENDED_AVATAR_HOSTS_HINT =
  'Accepted HTTPS hosts: i.imgur.com, avatars.githubusercontent.com, github.com/<username>.png, gravatar.com, or cdn.discordapp.com.'
