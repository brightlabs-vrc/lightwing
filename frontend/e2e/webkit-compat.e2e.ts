import http from 'node:http'
import { expect, test } from '@playwright/test'

const STUB_API_PORT = 4199
const VALID_TOKEN = 'valid-safari-session-token'
const REVOKED_TOKEN = 'revoked-other-device-token'

interface RecordedRequest {
  method: string
  path: string
  authorization?: string
  contentType?: string
}

const sampleEvent = {
  id: 'evt-webkit-1',
  name: 'MacBook Safari Grand Prix',
  description: 'Cross-origin WebKit compatibility verification event.',
  bannerUrl: null,
  ownerType: 'ORGANIZATION',
  organizationId: 'org-1',
  ownerUserId: null,
  ownerName: 'Bright Labs Racing',
  ownerSlug: 'bright-labs',
  ownerLogo: null,
  status: 'ONGOING',
  tag: 'OFFICIAL',
  deletedAt: null,
  scoringType: 1,
  scoringTypeLabel: 'points-based',
  scoringRulesMode: 'STANDARD',
  customScoringTables: null,
  classRestriction: null,
  granularParticipation: false,
  signupsLocked: false,
  scheduledAt: '2026-12-25T12:00:00Z',
  participantLimit: 16,
  maxConcurrentRaceParticipations: null,
  isTeamEvent: false,
  maxPrimaryRosterSize: null,
  maxBackupRosterSize: null,
  teams: [],
  raceEvents: [],
  members: [],
  schedules: [],
  pointsOverview: null,
  ladderOverview: [],
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
}

const sampleSession = {
  session: {
    token: VALID_TOKEN,
    expiresAt: '2027-01-22T00:00:00Z',
  },
  user: {
    id: 'user-safari-1',
    name: 'SafariRacer',
    slug: 'safari-racer',
    email: 'safari@discord.invalid',
    image: null,
    biography: '',
    careerOverview: '',
    vrchatUsername: 'SafariRacer',
    classTier: 'OP',
    siteRole: 'USER',
    teams: [],
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  },
}

let server: http.Server
let recordedRequests: RecordedRequest[] = []
let failSignInSocial = false

test.beforeAll(async () => {
  server = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', `http://127.0.0.1:${STUB_API_PORT}`)
    const origin = req.headers.origin

    // Mirror Encore's CORS headers for cross-origin frontend (localhost:5173 -> 127.0.0.1:4199)
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', origin)
      res.setHeader('Access-Control-Allow-Credentials', 'true')
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS')
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type')
      res.setHeader('Vary', 'Origin')
    }

    recordedRequests.push({
      method: req.method ?? 'GET',
      path: url.pathname,
      authorization: req.headers.authorization,
      contentType: req.headers['content-type'],
    })

    if (req.method === 'OPTIONS') {
      res.writeHead(204)
      res.end()
      return
    }

    const authHeader = req.headers.authorization

    // Mirror Encore's AuthHandler behavior: if Authorization is present with a
    // revoked/invalid token, reject even public endpoints with 401.
    if (authHeader && authHeader !== `Bearer ${VALID_TOKEN}`) {
      res.writeHead(401, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ code: 'unauthenticated', message: 'invalid or expired session' }))
      return
    }

    if (url.pathname === `/api/events/${sampleEvent.id}`) {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(sampleEvent))
      return
    }

    if (url.pathname === '/api/race-events-list') {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ races: [] }))
      return
    }

    if (url.pathname === '/auth.GetSession') {
      if (authHeader === `Bearer ${VALID_TOKEN}`) {
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify(sampleSession))
      } else {
        res.writeHead(401, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ code: 'unauthenticated', message: 'missing session token' }))
      }
      return
    }

    if (url.pathname === '/auth/sign-in/social') {
      if (failSignInSocial) {
        res.writeHead(500, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ code: 'internal', message: 'failed to initialize OAuth flow' }))
        return
      }
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ redirectUrl: 'http://localhost:5173/auth#access_token=' + VALID_TOKEN }))
      return
    }

    // Default empty JSON response for ancillary endpoints (e.g. quick search, notifications)
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ events: [], total: 0, teams: [], newsletters: [], entries: [] }))
  })

  await new Promise<void>((resolve) => {
    server.listen(STUB_API_PORT, '127.0.0.1', () => resolve())
  })
})

test.afterAll(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()))
  })
})

test.beforeEach(() => {
  recordedRequests = []
  failSignInSocial = false
})

test('loads public event details in WebKit without unnecessary CORS OPTIONS preflight', async ({ page }) => {
  await page.goto(`/events/${sampleEvent.id}`)

  await expect(page.getByText(sampleEvent.name)).toBeVisible()
  await expect(page.getByText('Error loading event')).toHaveCount(0)

  const eventRequests = recordedRequests.filter((r) => r.path === `/api/events/${sampleEvent.id}`)
  expect(eventRequests.length).toBeGreaterThanOrEqual(1)
  expect(eventRequests.some((r) => r.method === 'OPTIONS')).toBe(false)
  for (const req of eventRequests) {
    expect(req.contentType).toBeUndefined()
  }
})

test('recovers transparently on public event details when a stale revoked token is stored', async ({ page }) => {
  await page.addInitScript((token) => {
    window.localStorage.setItem('lightwing:session:token', token)
  }, REVOKED_TOKEN)

  await page.goto(`/events/${sampleEvent.id}`)

  await expect(page.getByText(sampleEvent.name)).toBeVisible()
  await expect(page.getByText('Error loading event')).toHaveCount(0)

  // Stale token should have been cleared from localStorage.
  const remainingToken = await page.evaluate(() => window.localStorage.getItem('lightwing:session:token'))
  expect(remainingToken).toBeNull()
})

test('loads public event details and completes OAuth callback when localStorage throws SecurityError', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() {
        throw new DOMException('The operation is insecure.', 'SecurityError')
      },
    })
  })

  await page.goto(`/events/${sampleEvent.id}`)
  await expect(page.getByText(sampleEvent.name)).toBeVisible()
  await expect(page.getByText('Error loading event')).toHaveCount(0)

  // Now simulate returning from Discord OAuth callback with #access_token=...
  await page.goto(`/auth#access_token=${VALID_TOKEN}`)
  await expect(page.getByText('SafariRacer')).toBeVisible()
})

test('displays a visible error alert on /auth when Discord sign-in fails', async ({ page }) => {
  failSignInSocial = true

  await page.goto('/auth')
  const signInButton = page.getByRole('button', { name: /continue with discord/i })
  await expect(signInButton).toBeVisible()
  await signInButton.click()

  await expect(page.getByText(/Unable to start Discord sign-in/i)).toBeVisible()
})
