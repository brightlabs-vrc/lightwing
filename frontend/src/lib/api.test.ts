import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  appClient,
  getStoredSessionToken,
  safeLocalStorageGet,
  safeLocalStorageSet,
  writeStoredSessionToken,
} from './api'

function createLocalStorageMock() {
  let store: Record<string, string> = {}
  return {
    getItem: (key: string) => store[key] ?? null,
    setItem: (key: string, value: string) => {
      store[key] = value
    },
    removeItem: (key: string) => {
      delete store[key]
    },
    clear: () => {
      store = {}
    },
  }
}

describe('Frontend API client (Safari / strict storage & stale-token resilience)', () => {
  const localStorageMock = createLocalStorageMock()

  beforeEach(() => {
    localStorageMock.clear()
    vi.stubGlobal('localStorage', localStorageMock)
    vi.stubGlobal('window', {
      location: {
        origin: 'https://comp.cosyne.jp.eu.org',
        hostname: 'comp.cosyne.jp.eu.org',
      },
      localStorage: localStorageMock,
    })
    writeStoredSessionToken(null)
    vi.restoreAllMocks()
  })

  afterEach(() => {
    writeStoredSessionToken(null)
    localStorageMock.clear()
    vi.unstubAllGlobals()
  })

  it('falls back to in-memory token storage when localStorage throws SecurityError', () => {
    const throwingStorage = {
      getItem: () => {
        throw new DOMException('The operation is insecure.', 'SecurityError')
      },
      setItem: () => {
        throw new DOMException('The operation is insecure.', 'SecurityError')
      },
      removeItem: () => {
        throw new DOMException('The operation is insecure.', 'SecurityError')
      },
    }
    vi.stubGlobal('localStorage', throwingStorage)

    expect(safeLocalStorageGet('any')).toBeNull()
    expect(safeLocalStorageSet('any', 'val')).toBe(false)

    writeStoredSessionToken('memory-only-token')
    expect(getStoredSessionToken()).toBe('memory-only-token')

    writeStoredSessionToken(null)
    expect(getStoredSessionToken()).toBeNull()
  })

  it('strips Content-Type and body on GET requests to avoid unnecessary CORS preflight', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ id: 'evt-1', name: 'Test Event' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    )
    vi.stubGlobal('fetch', fetchMock)

    const result = await appClient.eventmanager.GetEvent('evt-1')

    expect(result.id).toBe('evt-1')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [, init] = fetchMock.mock.calls[0]
    const headers = new Headers(init?.headers)
    expect(headers.has('Content-Type')).toBe(false)
    expect(init?.body).toBeUndefined()
  })

  it('clears a stale token and retries public GET once without Authorization on 401', async () => {
    writeStoredSessionToken('stale-revoked-token')

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ code: 'unauthenticated', message: 'invalid or expired session' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: 'evt-1', name: 'Recovered Event' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
    vi.stubGlobal('fetch', fetchMock)

    const result = await appClient.eventmanager.GetEvent('evt-1')

    expect(result.name).toBe('Recovered Event')
    expect(getStoredSessionToken()).toBeNull()
    expect(fetchMock).toHaveBeenCalledTimes(2)

    const firstHeaders = new Headers(fetchMock.mock.calls[0][1]?.headers)
    const secondHeaders = new Headers(fetchMock.mock.calls[1][1]?.headers)
    expect(firstHeaders.get('Authorization')).toBe('Bearer stale-revoked-token')
    expect(secondHeaders.has('Authorization')).toBe(false)
  })

  it('does not retry GetSession without Authorization on 401', async () => {
    writeStoredSessionToken('expired-token')

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ code: 'unauthenticated', message: 'invalid or expired session' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      }),
    )
    vi.stubGlobal('fetch', fetchMock)

    await expect(appClient.auth.GetSession()).rejects.toThrow()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(getStoredSessionToken()).toBeNull()
  })
})
