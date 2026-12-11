// @vitest-environment jsdom
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act, cleanup, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { HomePage, CAROUSEL_INTERVAL_MS } from '../routes/index'

const mockListPublicEvents = vi.fn()
const mockListPublicNewsletters = vi.fn()
const mockGetLeaderboard = vi.fn()

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: () => (opts: any) => opts,
  Link: React.forwardRef(({ children, to, params, ...props }: any, ref: any) => (
    <a ref={ref} href={typeof to === 'string' ? to : '#'} {...props}>
      {children}
    </a>
  )),
}))

vi.mock('../lib/public-api', () => ({
  listPublicEvents: (...args: any[]) => mockListPublicEvents(...args),
  listPublicNewsletters: (...args: any[]) => mockListPublicNewsletters(...args),
  getLeaderboard: (...args: any[]) => mockGetLeaderboard(...args),
}))

vi.mock('../hooks/usePageHead', () => ({
  usePageHead: () => {},
}))

const twoFeaturedEvents = [
  {
    id: 'evt_1',
    name: 'The Constellation Final',
    description: 'First featured event',
    status: 'PENDING',
    tag: 'OFFICIAL',
    classRestriction: 'OP',
    ownerName: 'Celestial Events',
    ownerLogo: 'https://example.com/celestial.png',
    bannerUrl: '',
    scheduledAt: '2026-12-13T06:00:00Z',
    createdAt: '2026-12-01T00:00:00Z',
  },
  {
    id: 'evt_2',
    name: 'Winter Derby Cup',
    description: 'Second featured event',
    status: 'PENDING',
    tag: 'OFFICIAL',
    classRestriction: 'G1',
    ownerName: 'Project UMA',
    ownerLogo: 'https://example.com/uma.png',
    bannerUrl: '',
    scheduledAt: '2026-12-20T06:00:00Z',
    createdAt: '2026-12-02T00:00:00Z',
  },
]

const sampleNewsletters = [
  {
    id: 'nl_1',
    organizationId: 'org_1',
    organizationName: 'Project UMA',
    organizationSlug: 'project-uma',
    organizationLogo: 'https://example.com/project-uma.png',
    authorId: 'u1',
    authorName: 'Valemont',
    title: 'Project UMA: Beyond the Track',
    slug: 'beyond-the-track',
    summary: 'Team Trailblazers spotlight and season updates.',
    content: '# Hello',
    status: 'PUBLISHED',
    publishedAt: '2026-12-07T01:26:00Z',
    createdAt: '2026-12-07T01:26:00Z',
    updatedAt: '2026-12-07T01:26:00Z',
  },
  {
    id: 'nl_2',
    organizationId: 'org_2',
    organizationName: 'Bright Labs',
    organizationSlug: 'bright-labs',
    organizationLogo: '',
    authorId: 'u2',
    authorName: 'Admin',
    title: 'Team Events are Coming!',
    slug: 'team-events',
    summary: 'Host those Champions Meet as One!',
    content: '# Teams',
    status: 'PUBLISHED',
    publishedAt: '2026-11-21T04:10:00Z',
    createdAt: '2026-11-21T04:10:00Z',
    updatedAt: '2026-11-21T04:10:00Z',
  },
]

const sampleLeaderboard = [
  {
    userId: 'u1',
    name: 'PopCorns',
    slug: 'popcorns',
    image: '',
    rank: 1,
    rating: 1812,
    totalPoints: 134,
    wins: 2,
    classTier: 'G2',
  },
]

function renderHome() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <HomePage />
    </QueryClientProvider>,
  )
}

describe('HomePage', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    mockListPublicEvents.mockResolvedValue({ events: twoFeaturedEvents, total: 2 })
    mockListPublicNewsletters.mockResolvedValue({ newsletters: sampleNewsletters, total: 2 })
    mockGetLeaderboard.mockResolvedValue({ entries: sampleLeaderboard, total: 1 })
  })

  afterEach(() => {
    cleanup()
    vi.useRealTimers()
    vi.clearAllMocks()
  })

  async function flushQueries() {
    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('The Constellation Final')
      expect(screen.getByTestId('home-news-list')).toBeTruthy()
    })
  }

  it('auto-transitions featured events periodically and stops permanently after manual interaction', async () => {
    renderHome()
    await flushQueries()

    // Slide 1 initially
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('The Constellation Final')

    // Advances automatically after CAROUSEL_INTERVAL_MS
    await act(async () => {
      vi.advanceTimersByTime(CAROUSEL_INTERVAL_MS)
    })
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Winter Derby Cup')

    // Manual interaction via Previous button returns to Slide 1 and permanently stops auto-advance
    fireEvent.click(screen.getByRole('button', { name: 'Previous featured event' }))
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('The Constellation Final')

    // Advance multiple intervals — must stay on Slide 1
    await act(async () => {
      vi.advanceTimersByTime(CAROUSEL_INTERVAL_MS * 3)
    })
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('The Constellation Final')
  })

  it('stops auto-transition permanently when a slide indicator dot is clicked', async () => {
    renderHome()
    await flushQueries()

    fireEvent.click(screen.getByRole('button', { name: 'Go to slide 2: Winter Derby Cup' }))
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Winter Derby Cup')

    await act(async () => {
      vi.advanceTimersByTime(CAROUSEL_INTERVAL_MS * 3)
    })
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Winter Derby Cup')
  })

  it('renders hero author badge in the top bar alongside navigation controls without duplicating it inside EventBanner', async () => {
    renderHome()
    await flushQueries()

    const authorBadge = screen.getByTestId('hero-author-badge')
    expect(authorBadge).toBeTruthy()
    expect(authorBadge.textContent).toContain('Celestial Events')

    const nextBtn = screen.getByRole('button', { name: 'Next featured event' })
    // Author badge and navigation controls share the same top-right flex container (siblings, no overlap)
    expect(authorBadge.parentElement).toBe(nextBtn.parentElement?.parentElement)

    // Only one Celestial Events logo image should exist (internal EventBanner watermark is hidden)
    expect(screen.getAllByAltText('Celestial Events')).toHaveLength(1)
  })

  it('renders news items with organization avatars and names instead of badges', async () => {
    renderHome()
    await flushQueries()

    const newsList = screen.getByTestId('home-news-list')
    const orgAvatarImg = screen.getByAltText('Project UMA') as HTMLImageElement
    expect(orgAvatarImg.src).toBe('https://example.com/project-uma.png')
    expect(newsList.contains(orgAvatarImg)).toBe(true)

    // Org without logo falls back to initials monogram
    expect(newsList.textContent).toContain('BL')
    expect(newsList.textContent).toContain('Bright Labs')

    // No PixelBadge (data-pxl-badge / role badge / star icon) should be inside the news list
    expect(newsList.querySelector('.hn-star-solid')).toBeNull()
  })

  it('cross-fades between mounted slide layers using opacity transitions', async () => {
    renderHome()
    await flushQueries()

    const slide0 = screen.getByTestId('hero-slide-backdrop-0')
    const slide1 = screen.getByTestId('hero-slide-backdrop-1')

    expect(slide0.className).toContain('transition-opacity')
    expect(slide0.className).toContain('opacity-100')
    expect(slide1.className).toContain('opacity-0')

    fireEvent.click(screen.getByRole('button', { name: 'Next featured event' }))

    expect(slide0.className).toContain('opacity-0')
    expect(slide1.className).toContain('opacity-100')
  })

  it('uses items-start on the bottom grid so the leaderboard card does not stretch to create excess whitespace', async () => {
    renderHome()
    await flushQueries()

    const bottomGrid = screen.getByTestId('home-bottom-grid')
    expect(bottomGrid.className).toContain('items-start')
    expect(bottomGrid.className).not.toContain('items-stretch')

    const leaderboardCard = screen.getByTestId('home-leaderboard-card')
    expect(leaderboardCard.className).not.toContain('h-full')
  })
})
