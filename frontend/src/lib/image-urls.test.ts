import { describe, expect, it } from 'vitest'
import { isDiscordCdnUrl, isExpiringDiscordUrl } from './image-urls'

describe('image-urls', () => {
  it('detects Discord CDN hosts', () => {
    expect(isDiscordCdnUrl('https://cdn.discordapp.com/avatars/123/abc.png')).toBe(true)
    expect(isDiscordCdnUrl('https://media.discordapp.net/attachments/1/2/banner.png?ex=123')).toBe(true)
    expect(isDiscordCdnUrl('https://images-ext-1.discordapp.net/external/abc')).toBe(true)
    expect(isDiscordCdnUrl('https://i.imgur.com/abc.webp')).toBe(false)
    expect(isDiscordCdnUrl('https://avatars.githubusercontent.com/u/1')).toBe(false)
    expect(isDiscordCdnUrl('')).toBe(false)
    expect(isDiscordCdnUrl('not-a-url')).toBe(false)
  })

  it('specifically flags expiring Discord attachment links', () => {
    expect(isExpiringDiscordUrl('https://cdn.discordapp.com/attachments/1/2/banner.png?ex=abc')).toBe(true)
    expect(isExpiringDiscordUrl('https://media.discordapp.net/attachments/1/2/banner.png')).toBe(true)
    expect(isExpiringDiscordUrl('https://cdn.discordapp.com/avatars/123/abc.png')).toBe(false)
    expect(isExpiringDiscordUrl('https://i.imgur.com/banner.webp')).toBe(false)
  })
})
