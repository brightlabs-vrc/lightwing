import Client, { Local } from './client'

function resolveApiBaseUrl(): string {
	const configuredBaseUrl = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim()
	if (configuredBaseUrl) {
		return configuredBaseUrl
	}

	if (typeof window !== 'undefined') {
		const { hostname, origin } = window.location
		if (hostname === 'localhost' || hostname === '127.0.0.1') {
			return Local
		}
		return origin
	}

	return Local
}

export const API_BASE_URL = resolveApiBaseUrl()

const SESSION_TOKEN_KEY = 'lightwing:session:token'

let inMemorySessionToken: string | null = null

export function safeLocalStorageGet(key: string): string | null {
  try {
    if (typeof globalThis === 'undefined' || !('localStorage' in globalThis)) {
      return null
    }
    const storage = globalThis.localStorage
    if (!storage) {
      return null
    }
    return storage.getItem(key)
  } catch {
    return null
  }
}

export function safeLocalStorageSet(key: string, value: string): boolean {
  try {
    if (typeof globalThis === 'undefined' || !('localStorage' in globalThis)) {
      return false
    }
    const storage = globalThis.localStorage
    if (!storage) {
      return false
    }
    storage.setItem(key, value)
    return true
  } catch {
    return false
  }
}

export function safeLocalStorageRemove(key: string): boolean {
  try {
    if (typeof globalThis === 'undefined' || !('localStorage' in globalThis)) {
      return false
    }
    const storage = globalThis.localStorage
    if (!storage) {
      return false
    }
    storage.removeItem(key)
    return true
  } catch {
    return false
  }
}

export function getStoredSessionToken(): string | null {
  const stored = safeLocalStorageGet(SESSION_TOKEN_KEY)
  if (stored !== null) {
    inMemorySessionToken = stored
    return stored
  }
  return inMemorySessionToken
}

export function writeStoredSessionToken(token: string | null) {
  inMemorySessionToken = token
  if (token) {
    safeLocalStorageSet(SESSION_TOKEN_KEY, token)
  } else {
    safeLocalStorageRemove(SESSION_TOKEN_KEY)
  }
}

function getRequestUrl(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input
  if (input instanceof URL) return input.toString()
  return input.url
}

function isAuthOnlyPath(url: string): boolean {
  return url.includes('/api/auth/session') || url.includes('/api/auth/sign-out')
}

export const appClient = new Client(API_BASE_URL, {
  fetcher: async (input, init) => {
    const method = (init?.method ?? 'GET').toUpperCase()
    const headers = new Headers(init?.headers)

    // Encore's generated client sets Content-Type: application/json and body: null
    // even on GET/HEAD requests. Stripping them avoids unnecessary CORS preflight
    // OPTIONS requests in Safari and other strict browsers.
    const nextInit: RequestInit = { ...init, headers }
    if ((method === 'GET' || method === 'HEAD') && nextInit.body == null) {
      delete nextInit.body
      headers.delete('Content-Type')
    }

    const hadExplicitAuth = headers.has('Authorization') || headers.has('authorization')
    const storedToken = hadExplicitAuth ? null : getStoredSessionToken()
    if (storedToken) {
      headers.set('Authorization', `Bearer ${storedToken}`)
    }

    const response = await fetch(input, nextInit)

    // If a stored token was rejected with 401, clear it (only if unchanged to avoid
    // racing a fresh login) and retry idempotent public GET/HEAD requests once
    // without Authorization so expired/revoked tokens never break public pages.
    if (response.status === 401 && storedToken) {
      if (getStoredSessionToken() === storedToken) {
        writeStoredSessionToken(null)
      }
      if ((method === 'GET' || method === 'HEAD') && !isAuthOnlyPath(getRequestUrl(input))) {
        const retryHeaders = new Headers(headers)
        retryHeaders.delete('Authorization')
        return fetch(input, { ...nextInit, headers: retryHeaders })
      }
    }

    return response
  },
})
