import { appClient } from './api'
import { MOCK_MODE } from './mock-mode'
import type { auth, eventmanager, scorecalc, teammanager } from './client'

export type LeaderboardEntry = scorecalc.LeaderboardEntry
export type LeaderboardResponse = scorecalc.LeaderboardResponse
export type GetLeaderboardParams = scorecalc.GetLeaderboardParams
export type TeamLeaderboardEntry = scorecalc.TeamLeaderboardEntry
export type TeamLeaderboardResponse = scorecalc.TeamLeaderboardResponse
export type GetTeamLeaderboardParams = scorecalc.GetTeamLeaderboardParams

const now = new Date().toISOString()

// Mock user profile map for public API mock mode
const mockUserProfileMap = new Map<string, auth.UserProfile>([
  ['mock-admin-1', {
    id: 'mock-admin-1',
    name: 'Mock Admin',
    slug: 'mock-admin',
    email: 'mock-admin@lightwing.local',
    image: null,
    biography: 'Local mock administrator account for frontend-only testing.',
    careerOverview: 'Testing dashboards and admin workflows.',
    vrchatUsername: null,
    classTier: null,
    siteRole: 'SITE_ADMIN',
    teams: [],
    createdAt: now,
    updatedAt: now,
  }],
  ['mock-user-1', {
    id: 'mock-user-1',
    name: 'Thunder Bolt',
    slug: 'thunder-bolt',
    email: 'bolt@lightwing.local',
    image: null,
    biography: 'A rapid competitor on the turf.',
    careerOverview: 'Sprinting specialist.',
    vrchatUsername: 'Bolt',
    classTier: 'OP',
    siteRole: 'USER',
    teams: [],
    createdAt: now,
    updatedAt: now,
  }],
  ['mock-user-2', {
    id: 'mock-user-2',
    name: 'Shadow Runner',
    slug: 'shadow-runner',
    email: 'shadow@lightwing.local',
    image: null,
    biography: 'Silent but swift.',
    careerOverview: 'Distance running.',
    vrchatUsername: 'Shadow',
    classTier: 'G3',
    siteRole: 'USER',
    teams: [],
    createdAt: now,
    updatedAt: now,
  }],
] as unknown as [string, auth.UserProfile][])

const mockRaceMembersMap = new Map<string, eventmanager.RaceEventMemberView[]>([
  [
    'race_mock_001',
    [
      { userId: 'mock-user-1', name: 'Bolt', classTier: 'OP', teamId: '', teamName: '', teamSlug: '', rosterRole: '' },
      { userId: 'mock-user-2', name: 'Shadow', classTier: 'G3', teamId: '', teamName: '', teamSlug: '', rosterRole: '' },
    ],
  ],
  [
    'race_mock_002',
    [
      { userId: 'mock-user-1', name: 'Bolt', classTier: 'OP', teamId: '', teamName: '', teamSlug: '', rosterRole: '' },
      { userId: 'mock-user-2', name: 'Shadow', classTier: 'G3', teamId: '', teamName: '', teamSlug: '', rosterRole: '' },
    ],
  ],
])

// Mock results for the mock races
const mockRaceResults = {
  'race_mock_001': [
    {
      id: 'res_mock_001',
      raceEventId: 'race_mock_001',
      userId: 'mock-user-1',
      position: 1,
      points: 10,
      gateNumber: 3,
      finishTime: '1:08.5',
      margin: null,
      passingOrder: '2-2-1',
      final3F: '34.2',
      resultStatus: 'PEN (POS-1)',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'res_mock_002',
      raceEventId: 'race_mock_001',
      userId: 'mock-user-2',
      position: 2,
      points: 6,
      gateNumber: 5,
      finishTime: '1:08.7',
      margin: '1 1/4',
      passingOrder: '1-1-2',
      final3F: '34.6',
      resultStatus: null,
      createdAt: now,
      updatedAt: now,
    },
  ],
  'race_mock_002': [
    {
      id: 'res_mock_003',
      raceEventId: 'race_mock_002',
      userId: 'mock-user-2',
      position: 1,
      points: 10,
      gateNumber: 2,
      finishTime: '1:37.2',
      margin: null,
      passingOrder: '4-3-1',
      final3F: '36.1',
      resultStatus: null,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'res_mock_004',
      raceEventId: 'race_mock_002',
      userId: 'mock-user-1',
      position: null,
      points: 0,
      gateNumber: 8,
      finishTime: null,
      margin: null,
      passingOrder: null,
      final3F: null,
      resultStatus: 'DEFERRED',
      createdAt: now,
      updatedAt: now,
    },
  ],
} as unknown as Record<string, eventmanager.RaceResultView[]>

const LOCAL_STORAGE_KEY = 'lightwing:mock:public_events'

function loadMockEvents(): eventmanager.EventDetail[] {
  if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
    const stored = globalThis.localStorage.getItem(LOCAL_STORAGE_KEY)
    if (stored) {
      try {
        return JSON.parse(stored)
      } catch {
        // fallback
      }
    }
  }
  return [
    {
      id: 'evt_mock_001',
      name: 'Summer Sprint Invitational',
      description: 'Mock event used for public UI layout testing.',
      ownerType: 'ORGANIZATION',
      organizationId: 'org_mock_urs',
      ownerUserId: null,
      ownerName: 'UMA Racing Society',
      ownerSlug: 'uma-racing-society',
      ownerLogo: 'https://placehold.co/120x120/2563eb/ffffff?text=UMA',
      status: 'PENDING',
      tag: 'OFFICIAL',
      scoringType: 1,
      scoringTypeLabel: 'points-based',
      scoringRulesMode: 'STANDARD',
      customScoringTables: null,
      classRestriction: 'OP',
      granularParticipation: true,
      signupsLocked: false,
      scheduledAt: null,
      participantLimit: null,
      maxConcurrentRaceParticipations: null,
      raceEvents: [
        {
          id: 'race_mock_001',
          eventId: 'evt_mock_001',
          name: 'Summer Sprint Turf',
          sequence: 1,
          distanceMeters: 1200,
          trackType: 'Turf',
          location: 'Kyoto Racecourse',
          scoringType: 1,
          classRestriction: 'OP',
          startsAt: now,
          endsAt: now,
          participantLimit: null,
          createdAt: now,
          updatedAt: now,
          members: [
            { userId: 'mock-user-1', name: 'Bolt', classTier: 'OP' },
            { userId: 'mock-user-2', name: 'Shadow', classTier: 'G3' },
          ],
        } as any,
        {
          id: 'race_mock_002',
          eventId: 'evt_mock_001',
          name: 'Summer Sprint Dirt',
          sequence: 2,
          distanceMeters: 1600,
          trackType: 'Dirt',
          location: 'Hanshin Racecourse',
          scoringType: 1,
          classRestriction: null,
          startsAt: now,
          endsAt: now,
          participantLimit: null,
          createdAt: now,
          updatedAt: now,
          members: [
            { userId: 'mock-user-1', name: 'Bolt', classTier: 'OP' },
            { userId: 'mock-user-2', name: 'Shadow', classTier: 'G3' },
          ],
        } as any,
      ],
      members: [
        { userId: 'mock-user-1', name: 'Bolt', classTier: 'OP' },
        { userId: 'mock-user-2', name: 'Shadow', classTier: 'G3' },
      ],
      schedules: [],
      pointsOverview: [
        { userId: 'mock-user-1', name: 'Bolt', points: 10, resultStatus: null },
        { userId: 'mock-user-2', name: 'Shadow', points: 6, resultStatus: null },
        { userId: 'mock-user-3', name: 'Galloper', points: 0, resultStatus: 'DNF' },
      ],
      ladderOverview: null,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'evt_mock_003',
      name: 'Archived Championship',
      description: 'A concluded event visible to the public.',
      ownerType: 'USER',
      organizationId: null,
      ownerUserId: 'mock-user-2',
      ownerName: 'Shadow',
      ownerSlug: 'usr_mock_shadow',
      ownerLogo: '/fallback_avatar.jpg',
      status: 'CONCLUDED',
      scoringType: 2,
      scoringTypeLabel: 'ladder-elo',
      scoringRulesMode: null,
      customScoringTables: null,
      classRestriction: null,
      granularParticipation: false,
      signupsLocked: false,
      scheduledAt: null,
      participantLimit: null,
      maxConcurrentRaceParticipations: null,
      raceEvents: [],
      members: [],
      schedules: [],
      pointsOverview: null,
      ladderOverview: [],
      createdAt: now,
      updatedAt: now,
    },
  ] as unknown as eventmanager.EventDetail[]
}

export function saveMockEvents(events: eventmanager.EventDetail[]) {
  console.log("saveMockEvents called w/ length:", events.length);
  if (typeof window !== 'undefined' && window.localStorage) {
    console.log("Saving mock events to localStorage:", LOCAL_STORAGE_KEY);
    window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(events))
  } else {
    console.log("window.localStorage not available!");
  }
}

// Mock events for public API - excluding DRAFT events
export let mockPublicEvents: eventmanager.EventDetail[] = loadMockEvents()

function getCurrentMockUserId(): string | null {
  if (!MOCK_MODE) return null
  const stored = globalThis.localStorage.getItem('lightwing:mock:session')
  if (!stored) return null
  try {
    const session = JSON.parse(stored) as { user?: { id: string } }
    return session.user?.id ?? null
  } catch {
    return null
  }
}

export async function listPublicEvents(
  limit?: number,
  offset?: number,
): Promise<{ events: eventmanager.EventListItem[]; total: number }> {
  if (!MOCK_MODE) {
    return appClient.eventmanager.ListPublicEvents({
      Limit: limit ?? 0,
      Offset: offset ?? 0,
    })
  }
  mockPublicEvents = loadMockEvents()

  let events = mockPublicEvents.map((e) => ({
    id: e.id,
    name: e.name,
    description: e.description,
    bannerUrl: e.bannerUrl ?? null,
    ownerType: e.ownerType,
    organizationId: e.organizationId,
    ownerUserId: e.ownerUserId,
    ownerName: e.ownerName ?? null,
    ownerSlug: e.ownerSlug ?? null,
    ownerLogo: e.ownerLogo ?? null,
    status: e.status,
    tag: e.tag ?? 'OFFICIAL',
    deletedAt: e.deletedAt ?? null,
    scoringType: e.scoringType,
    scoringTypeLabel: e.scoringTypeLabel,
    classRestriction: e.classRestriction,
    granularParticipation: e.granularParticipation,
    signupsLocked: e.signupsLocked,
    scheduledAt: e.scheduledAt,
    participantLimit: e.participantLimit,
    maxConcurrentRaceParticipations: e.maxConcurrentRaceParticipations,
    isTeamEvent: e.isTeamEvent ?? false,
    maxPrimaryRosterSize: e.maxPrimaryRosterSize ?? 0,
    maxBackupRosterSize: e.maxBackupRosterSize ?? 0,
    teamCount: e.teams?.length ?? 0,
    raceCount: e.raceEvents.length,
    memberCount: e.members.length,
    createdAt: e.createdAt,
    updatedAt: e.updatedAt,
  }))

  const total = events.length
  if (offset !== undefined) {
    events = events.slice(offset)
  }
  if (limit !== undefined) {
    events = events.slice(0, limit)
  }

  return { events, total }
}

function isEligible(
  participantTier: string | null,
  eventRestriction: string | null,
): boolean {
  // PRE_OP and OP are treated as equivalent to unrestricted / none (null)
  const normParticipant = (participantTier === 'PRE_OP' || participantTier === 'OP') ? null : participantTier
  const normRestriction = (eventRestriction === 'PRE_OP' || eventRestriction === 'OP') ? null : eventRestriction

  if (normRestriction === null) {
    return true
  }
  if (normParticipant === null) {
    return false
  }
  if (normParticipant === normRestriction) {
    return true
  }
  const order = ['PRE_OP', 'OP', 'G3', 'G2', 'G1']
  const pIdx = order.indexOf(normParticipant)
  const rIdx = order.indexOf(normRestriction)
  if (pIdx === -1 || rIdx === -1) {
    return false
  }
  return rIdx === pIdx - 1
}

export async function getPublicEvent(eventId: string): Promise<eventmanager.EventDetail> {
  if (!MOCK_MODE) {
    return appClient.eventmanager.GetEvent(eventId)
  }
  mockPublicEvents = loadMockEvents()
  const event = mockPublicEvents.find((e) => e.id === eventId)
  if (!event) throw new Error('Event not found')
  return event
}

export async function joinEvent(
  eventId: string,
  _authorization: string,
): Promise<eventmanager.EventDetail> {
  if (!MOCK_MODE) {
    return appClient.eventmanager.JoinEvent({ eventId })
  }

  mockPublicEvents = loadMockEvents()
  const eventIndex = mockPublicEvents.findIndex((e) => e.id === eventId)
  if (eventIndex === -1) throw new Error('Event not found')

  const event = mockPublicEvents[eventIndex]
  if (event.status !== 'PENDING' && event.status !== 'ONGOING') {
    throw new Error('Event is not open for public signup')
  }

  if (event.signupsLocked) {
    throw new Error('Signups are locked for this event')
  }

  const userId = getCurrentMockUserId()
  if (!userId) throw new Error('Not authenticated')

  const user = mockUserProfileMap.get(userId)
  if (!user) throw new Error('User not found')

  const eventRestriction = event.classRestriction
  const userTier = user.classTier
  if (!isEligible(userTier, eventRestriction)) {
    throw new Error('Participant class tier does not satisfy the event class restriction')
  }

  const isAlreadyMember = event.members.some((m) => m.userId === userId)
  if (!isAlreadyMember) {
    mockPublicEvents[eventIndex] = {
      ...event,
      members: [
        ...event.members,
        {
          userId,
          name: user.vrchatUsername ?? user.name,
          slug: user.slug ?? '',
          image: user.image ?? '',
          siteRole: user.siteRole ?? 'USER',
          classTier: userTier,
          teamId: '',
          teamName: '',
          teamSlug: '',
          rosterRole: '',
        },
      ],
    }
  }

  saveMockEvents(mockPublicEvents)
  return mockPublicEvents[eventIndex]
}

export async function leaveEvent(
  eventId: string,
  _authorization: string,
): Promise<eventmanager.EventDetail> {
  if (!MOCK_MODE) {
    return appClient.eventmanager.LeaveEvent({ EventID: eventId })
  }

  mockPublicEvents = loadMockEvents()
  const eventIndex = mockPublicEvents.findIndex((e) => e.id === eventId)
  if (eventIndex === -1) throw new Error('Event not found')

  const event = mockPublicEvents[eventIndex]
  if (event.signupsLocked) {
    throw new Error('Signups are locked for this event')
  }

  const userId = getCurrentMockUserId()
  if (!userId) throw new Error('Not authenticated')

  mockPublicEvents[eventIndex] = {
    ...event,
    members: event.members.filter((m) => m.userId !== userId),
  }

  saveMockEvents(mockPublicEvents)
  return mockPublicEvents[eventIndex]
}

export async function getMyProfile(userId: string): Promise<auth.UserProfile> {
  if (!MOCK_MODE) {
    return appClient.auth.GetUser(userId)
  }
  const user = mockUserProfileMap.get(userId)
  if (!user) throw new Error('User not found')
  return user
}

export async function updateMyProfile(
  userId: string,
  params: {
    name?: string
    slug?: string
    image?: string | null
    biography?: string | null
    careerOverview?: string | null
    vrchatUsername?: string | null
  },
  authorization: string,
): Promise<auth.UserProfile> {
  if (!MOCK_MODE) {
    return appClient.auth.UpdateUser({
      id: userId,
      Authorization: authorization,
      name: params.name,
      slug: params.slug,
      image: params.image === null ? '' : params.image,
      biography: params.biography,
      careerOverview: params.careerOverview,
      vrchatUsername: params.vrchatUsername,
    } as unknown as auth.UpdateUserRequest)
  }

  const existing = mockUserProfileMap.get(userId)
  if (!existing) throw new Error('User not found')

  const updated: auth.UserProfile = {
    ...existing,
    name: params.name ?? (existing.vrchatUsername ?? existing.name),
    slug: params.slug ?? existing.slug,
    image: params.image === undefined ? existing.image : (params.image ?? ''),
    biography: params.biography ?? existing.biography,
    careerOverview: params.careerOverview ?? existing.careerOverview,
    vrchatUsername: params.vrchatUsername ?? existing.vrchatUsername,
    updatedAt: new Date().toISOString(),
  }

  mockUserProfileMap.set(userId, updated)

  const stored = globalThis.localStorage.getItem('lightwing:mock:session')
  if (stored && params.vrchatUsername !== undefined) {
    try {
      const session = JSON.parse(stored) as any
      session.user.vrchatUsername = params.vrchatUsername
      globalThis.localStorage.setItem('lightwing:mock:session', JSON.stringify(session))
    } catch {
      // ignore
    }
  }

  return updated
}

export async function listPublicRaceEvents(
  eventId: string,
): Promise<{ races: eventmanager.RaceEventDetail[] }> {
  if (!MOCK_MODE) {
    return appClient.eventmanager.ListRaceEvents({ EventID: eventId })
  }
  mockPublicEvents = loadMockEvents()
  const event = mockPublicEvents.find((e) => e.id === eventId)
  if (!event) throw new Error('Event not found')
  const races = (event.raceEvents ?? []).map((r) => ({
    ...r,
    members: mockRaceMembersMap.get(r.id) ?? [],
  })) as eventmanager.RaceEventDetail[]
  return { races }
}

export async function getPublicRaceResults(
  eventId: string,
  raceId: string,
): Promise<{ results: eventmanager.RaceResultView[] }> {
  if (!MOCK_MODE) {
    return appClient.eventmanager.ListRaceResults({ EventID: eventId, RaceID: raceId })
  }
  let results = mockRaceResults[raceId] ?? []
  if (typeof window !== 'undefined' && window.localStorage) {
    const stored = window.localStorage.getItem('lightwing:mock:race_results')
    if (stored) {
      try {
        const parsed = JSON.parse(stored)
        if (parsed[raceId]) {
          results = parsed[raceId]
        }
      } catch {
        // ignore
      }
    }
  }
  return { results }
}

export async function getPublicRaceEvent(
  eventId: string,
  raceId: string,
): Promise<eventmanager.RaceEventDetail> {
  if (!MOCK_MODE) {
    return appClient.eventmanager.GetRaceEvent({ EventID: eventId, RaceID: raceId })
  }
  mockPublicEvents = loadMockEvents()
  const event = mockPublicEvents.find((e) => e.id === eventId)
  if (!event) throw new Error('Event not found')
  const race = (event.raceEvents as eventmanager.RaceEventDetail[] ?? []).find((r) => r.id === raceId)
  if (!race) throw new Error('Race not found')
  return {
    ...race,
    members: mockRaceMembersMap.get(raceId) ?? [],
  }
}

export async function joinRaceEvent(
  eventId: string,
  raceId: string,
  _authorization: string,
): Promise<eventmanager.RaceEventDetail> {
  if (!MOCK_MODE) {
    return appClient.eventmanager.JoinRaceEvent({ eventId, raceId })
  }

  mockPublicEvents = loadMockEvents()
  const eventIndex = mockPublicEvents.findIndex((e) => e.id === eventId)
  if (eventIndex === -1) throw new Error('Event not found')

  const event = mockPublicEvents[eventIndex]
  if (event.signupsLocked) {
    throw new Error('Signups are locked for this event')
  }

  const raceIndex = event.raceEvents.findIndex((r) => r.id === raceId)
  if (raceIndex === -1) throw new Error('Race not found')

  const userId = getCurrentMockUserId()
  if (!userId) throw new Error('Not authenticated')

  const user = mockUserProfileMap.get(userId)
  if (!user) throw new Error('User not found')

  // Require user to be event member first unless it's a granular participation event
  const isEventMember = event.members.some((m) => m.userId === userId)
  if (!isEventMember) {
    if (!event.granularParticipation) {
      throw new Error('User is not a member of this event')
    }
    // Auto-enroll user as event member
    event.members = [
      ...event.members,
      {
        userId,
        name: user.vrchatUsername ?? user.name,
        slug: user.slug ?? '',
        image: user.image ?? '',
        siteRole: user.siteRole ?? 'USER',
        classTier: user.classTier,
        teamId: '',
        teamName: '',
        teamSlug: '',
        rosterRole: '',
      },
    ]
  }

  const targetRestriction = event.raceEvents[raceIndex].classRestriction ?? event.classRestriction
  const userTier = user.classTier

  if (!isEligible(userTier, targetRestriction)) {
    throw new Error('Participant class tier does not satisfy the race class restriction')
  }

  let raceMembers = mockRaceMembersMap.get(raceId) ?? []
  if (!raceMembers.some((m) => m.userId === userId)) {
    raceMembers = [
      ...raceMembers,
      {
        userId,
        name: user.vrchatUsername ?? user.name,
        classTier: userTier,
        teamId: '',
        teamName: '',
        teamSlug: '',
        rosterRole: '',
      },
    ]
    mockRaceMembersMap.set(raceId, raceMembers)
  }

  const joinedRace = {
    ...event.raceEvents[raceIndex],
    members: raceMembers,
  } as any

  event.raceEvents[raceIndex] = joinedRace

  saveMockEvents(mockPublicEvents)
  return joinedRace
}

export async function leaveRaceEvent(
  eventId: string,
  raceId: string,
  _authorization: string,
): Promise<eventmanager.RaceEventDetail> {
  if (!MOCK_MODE) {
    return appClient.eventmanager.LeaveRaceEvent({ eventId, raceId })
  }

  mockPublicEvents = loadMockEvents()
  const eventIndex = mockPublicEvents.findIndex((e) => e.id === eventId)
  if (eventIndex === -1) throw new Error('Event not found')

  const event = mockPublicEvents[eventIndex]
  if (event.signupsLocked) {
    throw new Error('Signups are locked for this event')
  }

  const raceIndex = event.raceEvents.findIndex((r) => r.id === raceId)
  if (raceIndex === -1) throw new Error('Race not found')

  const userId = getCurrentMockUserId()
  if (!userId) throw new Error('Not authenticated')

  let raceMembers = mockRaceMembersMap.get(raceId) ?? []
  raceMembers = raceMembers.filter((m) => m.userId !== userId)
  mockRaceMembersMap.set(raceId, raceMembers)

  const updatedRace = {
    ...event.raceEvents[raceIndex],
    members: raceMembers,
  } as any

  event.raceEvents[raceIndex] = updatedRace

  if (event.granularParticipation) {
    const userHasOtherRaces = event.raceEvents.some((r, idx) => {
      if (idx === raceIndex) return false
      const members = mockRaceMembersMap.get(r.id) ?? []
      return members.some((m) => m.userId === userId)
    })
    if (!userHasOtherRaces) {
      event.members = event.members.filter((m) => m.userId !== userId)
    }
  }

  saveMockEvents(mockPublicEvents)
  return updatedRace
}

export async function getLeaderboard(
  params: Partial<GetLeaderboardParams> = {},
): Promise<LeaderboardResponse> {
  if (!MOCK_MODE) {
    return appClient.scorecalc.GetLeaderboard({
      SortBy: params.SortBy ?? '',
      Search: params.Search ?? '',
      ClassTier: params.ClassTier ?? '',
      Year: params.Year ?? 0,
      AllTime: params.AllTime ?? false,
      Limit: params.Limit ?? 10,
      Offset: params.Offset ?? 0,
    })
  }

  const currentYear = new Date().getUTCFullYear()
  const selectedYear = params.Year && params.Year > 0 ? params.Year : currentYear

  const mockEntries: LeaderboardEntry[] = [
    {
      rank: 1,
      userId: 'mock-user-1',
      name: 'Thunder Bolt',
      slug: 'thunder-bolt',
      image: '',
      classTier: 'G1',
      totalPoints: 120,
      averagePosition: 1.2,
      averagePointsPerSeason: 60.0,
      eventsParticipated: 2,
      racesParticipated: 4,
      wins: 3,
      rating: 1648,
      ratingDeviation: 142,
      ratingVolatility: 0.059,
      peakRating: 1662,
      seasonRatingDelta: 148,
      siteRole: 'USER',
    isProvisional: true,
    },
    {
      rank: 2,
      userId: 'mock-user-2',
      name: 'Shadow Runner',
      slug: 'shadow-runner',
      image: '',
      classTier: 'G3',
      totalPoints: 95,
      averagePosition: 2.1,
      averagePointsPerSeason: 47.5,
      eventsParticipated: 2,
      racesParticipated: 4,
      wins: 1,
      rating: 1532,
      ratingDeviation: 155,
      ratingVolatility: 0.06,
      peakRating: 1550,
      seasonRatingDelta: 32,
      siteRole: 'USER',
    isProvisional: true,
    },
    {
      rank: 3,
      userId: 'mock-admin-1',
      name: 'Mock Admin',
      slug: 'mock-admin',
      image: '',
      classTier: '',
      totalPoints: 40,
      averagePosition: 3.5,
      averagePointsPerSeason: 20.0,
      eventsParticipated: 1,
      racesParticipated: 2,
      wins: 0,
      rating: 1418,
      ratingDeviation: 215,
      ratingVolatility: 0.061,
      peakRating: 1500,
      seasonRatingDelta: -82,
      siteRole: 'USER',
    isProvisional: true,
    },
  ]

  let filtered = selectedYear === currentYear ? [...mockEntries] : []
  if (params.Search) {
    const s = params.Search.toLowerCase()
    filtered = filtered.filter(
      (e) =>
        e.name.toLowerCase().includes(s) ||
        (e.slug && e.slug.toLowerCase().includes(s)),
    )
  }

  if (params.ClassTier) {
    const ct = params.ClassTier.toUpperCase()
    filtered = filtered.filter(
      (e) => e.classTier && e.classTier.toUpperCase() === ct,
    )
  }

  if (params.SortBy === 'rating') {
    filtered.sort((a, b) => b.rating - a.rating)
  } else if (params.SortBy === 'avgPosition') {
    filtered.sort((a, b) => a.averagePosition - b.averagePosition)
  } else if (params.SortBy === 'avgPointsPerSeason') {
    filtered.sort((a, b) => b.averagePointsPerSeason - a.averagePointsPerSeason)
  } else {
    filtered.sort((a, b) => b.totalPoints - a.totalPoints)
  }

  const offset = params.Offset ?? 0
  const limit = params.Limit ?? 10
  const pageEntries = filtered.slice(offset, offset + limit)

  return {
    entries: pageEntries,
    total: filtered.length,
    year: selectedYear,
    availableYears: [currentYear],
    calculatedAt: new Date().toISOString(),
  }
}

export async function getPublicUserProfile(userOrSlug: string): Promise<auth.UserProfile> {
  if (!MOCK_MODE) {
    try {
      return await appClient.auth.GetUserBySlug({ Slug: userOrSlug })
    } catch {
      return await appClient.auth.GetUser(userOrSlug)
    }
  }

  for (const user of mockUserProfileMap.values()) {
    if (user.id === userOrSlug || user.slug === userOrSlug) {
      return user
    }
  }
  throw new Error('User not found')
}

export async function getPublicTeamProfile(teamOrSlug: string): Promise<teammanager.Team> {
  if (!MOCK_MODE) {
    try {
      return await appClient.teammanager.GetTeamBySlug({ Slug: teamOrSlug })
    } catch {
      return await appClient.teammanager.GetTeam(teamOrSlug)
    }
  }

  return {
    id: 'org_mock_urs',
    name: 'UMA Racing Society',
    slug: 'uma-racing-society',
    logo: 'https://placehold.co/120x120/2563eb/ffffff?text=UMA',
    description: `Let's think with horses! Bright Labs is a group focusing more on Uma Musume/Keiba-style games. We're a group of artists and developers who loves the franchise who makes worlds!

### Socials
- [GitHub](https://github.com)
- [VRChat](https://vrchat.com)`,
    status: 'APPROVED',
    primaryOrganizationId: '',
    isOrganization: false,
    organizations: [],
    teams: [],
    administratorSlotsRemaining: 3,
    stats: {
      rankingAverage: 1.5,
      pointsAverage: 88.5,
      seasonRank: 1,
      averagePointsPerEvent: 95.0,
      teamEventsParticipated: 0,
      teamTotalPoints: 0,
      teamAveragePoints: 0,
      teamEventRankAverage: 0,
      seasonRankSource: 'MEMBER_AVERAGE',
      year: new Date().getUTCFullYear(),
      availableYears: [new Date().getUTCFullYear()],
    },
    members: [
      { userId: 'mock-user-1', name: 'Thunder Bolt', slug: 'thunder-bolt', image: '', role: 'ADMINISTRATOR', siteRole: 'USER' },
      { userId: 'mock-user-2', name: 'Shadow Runner', slug: 'shadow-runner', image: '', role: 'MEMBER', siteRole: 'USER' },
    ],
  }
}

export async function getTeamLeaderboard(
  params: Partial<GetTeamLeaderboardParams> = {},
): Promise<TeamLeaderboardResponse> {
  if (!MOCK_MODE) {
    return appClient.scorecalc.GetTeamLeaderboard({
      SortBy: params.SortBy ?? '',
      Search: params.Search ?? '',
      Year: params.Year ?? 0,
      AllTime: params.AllTime ?? false,
      Limit: params.Limit ?? 10,
      Offset: params.Offset ?? 0,
    })
  }
  const currentYear = new Date().getUTCFullYear()
  return {
    entries: [],
    total: 0,
    year: params.AllTime ? 0 : (params.Year && params.Year > 0 ? params.Year : currentYear),
    availableYears: [currentYear],
    rankingSource: 'TEAM_EVENTS',
    calculatedAt: new Date().toISOString(),
  }
}

export async function getTeamStats(
  id: string,
  options: { year?: number; allTime?: boolean } = {},
): Promise<teammanager.TeamStats> {
  if (!MOCK_MODE) {
    return appClient.teammanager.GetTeamStats({
      ID: id,
      Year: options.year ?? 0,
      AllTime: options.allTime ?? false,
    })
  }
  const currentYear = new Date().getUTCFullYear()
  return {
    rankingAverage: 0,
    pointsAverage: 0,
    seasonRank: 0,
    averagePointsPerEvent: 0,
    teamEventsParticipated: 0,
    teamTotalPoints: 0,
    teamAveragePoints: 0,
    teamEventRankAverage: 0,
    seasonRankSource: 'MEMBER_AVERAGE',
    year: options.allTime ? 0 : (options.year ?? currentYear),
    availableYears: [currentYear],
  }
}

export async function getUserRaceRecords(
  userId: string,
  limit?: number,
  offset?: number,
  year?: number,
): Promise<eventmanager.ListUserRaceRecordsResponse> {
  if (!MOCK_MODE) {
    return appClient.eventmanager.GetUserRaceRecords(userId, {
      UserID: userId,
      Year: year ?? 0,
      Limit: limit ?? 10,
      Offset: offset ?? 0,
    })
  }

  const mockRecords: eventmanager.UserRaceRecordView[] = [
    {
      resultId: 'res_mock_001',
      position: 1,
      points: 10,
      finishTime: '1:08.5',
      resultStatus: '',
      resultCreatedAt: now,
      ratingBefore: 1612,
      ratingAfter: 1648,
      ratingDelta: 36,
      rdAfter: 142,
      raceId: 'race_mock_001',
      raceName: 'Summer Sprint Turf',
      raceSequence: 1,
      raceGrade: 'OP',
      eventId: 'evt_mock_001',
      eventName: 'Summer Sprint Invitational',
      eventTag: 'OFFICIAL',
      eventScheduledAt: now,
      teamId: '',
      teamName: '',
      teamSlug: '',
    },
    {
      resultId: 'res_mock_004',
      position: 0,
      points: 0,
      finishTime: '',
      resultStatus: 'DEFERRED',
      resultCreatedAt: now,
      ratingBefore: 0,
      ratingAfter: 0,
      ratingDelta: 0,
      rdAfter: 0,
      raceId: 'race_mock_002',
      raceName: 'Summer Sprint Dirt',
      raceSequence: 2,
      raceGrade: 'OP',
      eventId: 'evt_mock_001',
      eventName: 'Summer Sprint Invitational',
      eventTag: 'OFFICIAL',
      eventScheduledAt: now,
      teamId: '',
      teamName: '',
      teamSlug: '',
    },
  ]

  const total = mockRecords.length
  const sliced = mockRecords.slice(offset ?? 0, (offset ?? 0) + (limit ?? 10))
  return {
    records: sliced,
    total,
  }
}

const mockPublicNewsletters: teammanager.Newsletter[] = [
  {
    id: 'nl_mock_001',
    organizationId: 'org_mock_urs',
    organizationName: 'Uma Racing Society',
    organizationSlug: 'urs',
    organizationLogo: '',
    ownerType: 'ORGANIZATION',
    teamId: '',
    authorId: 'mock-admin-1',
    authorName: 'Mock Admin',
    authorSlug: 'mock-admin',
    authorImage: '',
    authorSiteRole: 'SITE_ADMIN',
    title: 'Season 4 Grand Prix Schedule & Rule Updates',
    slug: 'season-4-grand-prix-schedule',
    summary: 'Key dates, track rotations, and class tier adjustments for the upcoming Season 4 Grand Prix.',
    thumbnailUrl: '',
    content: '# Season 4 Grand Prix\n\nWelcome racers! Here is everything you need to know for **Season 4**.\n\n## Key Dates\n- **Qualifiers:** Next Saturday at 20:00 UTC\n- **Finals:** End of month\n\n> Make sure your team rosters are finalized before lock-in!',
    status: 'PUBLISHED',
    publishedAt: now,
    editedAt: '',
    editedByUserId: '',
    editedByName: '',
    editedBySlug: '',
    editedBySiteRole: '',
    createdAt: now,
    updatedAt: now,
  },
]

export async function listPublicNewsletters(
  params: Partial<teammanager.ListPublicNewslettersRequest> = {},
): Promise<teammanager.ListNewslettersResponse> {
  const req: teammanager.ListPublicNewslettersRequest = {
    OrganizationID: params.OrganizationID ?? '',
    Search: params.Search ?? '',
    Limit: params.Limit ?? 20,
    Offset: params.Offset ?? 0,
  }
  if (!MOCK_MODE) {
    return appClient.teammanager.ListPublicNewsletters(req)
  }

  let items = mockPublicNewsletters.filter((n) => n.status === 'PUBLISHED')
  if (req.OrganizationID) {
    items = items.filter((n) => n.organizationId === req.OrganizationID || n.organizationSlug === req.OrganizationID)
  }
  if (req.Search && req.Search.trim()) {
    const q = req.Search.trim().toLowerCase()
    items = items.filter(
      (n) =>
        n.title.toLowerCase().includes(q) ||
        (n.summary ?? '').toLowerCase().includes(q) ||
        n.organizationName.toLowerCase().includes(q),
    )
  }
  const offset = req.Offset ?? 0
  const limit = req.Limit ?? 20
  return {
    newsletters: items.slice(offset, offset + limit),
    total: items.length,
  }
}

export async function getPublicNewsletter(idOrSlug: string): Promise<teammanager.Newsletter> {
  if (!MOCK_MODE) {
    return appClient.teammanager.GetPublicNewsletter(idOrSlug)
  }
  const found = mockPublicNewsletters.find(
    (n) => n.status === 'PUBLISHED' && (n.id === idOrSlug || n.slug === idOrSlug),
  )
  if (!found) {
    throw new Error('Newsletter not found')
  }
  return found
}

const mockPublicOrganizations: teammanager.LinkedOrganization[] = [
  {
    id: 'org_mock_urs',
    name: 'UMA Racing Society',
    slug: 'uma-racing-society',
    logo: 'https://placehold.co/120x120/2563eb/ffffff?text=UMA',
    description: 'Premier competitive VR racing league organizing seasonal G1–G3 circuits.',
    orgType: 'ORGANIZATION',
    status: 'APPROVED',
    isPrimary: true,
    memberCount: 24,
  },
]

const mockPublicTeams: teammanager.TeamListItem[] = [
  {
    id: 'team_mock_001',
    name: 'Team Spica',
    slug: 'team-spica',
    logo: '',
    description: 'High-speed turf specialists competing in the G1 Mile and Sprint circuits.',
    status: 'APPROVED',
    primaryOrganizationId: 'org_mock_urs',
    organizations: mockPublicOrganizations,
    administratorSlotsRemaining: 2,
    memberCount: 7,
  },
  {
    id: 'team_mock_002',
    name: 'Team Rigil',
    slug: 'team-rigil',
    logo: '',
    description: 'Veteran endurance and dirt-track squad.',
    status: 'APPROVED',
    primaryOrganizationId: 'org_mock_urs',
    organizations: mockPublicOrganizations,
    administratorSlotsRemaining: 1,
    memberCount: 6,
  },
]

export async function listPublicTeams(
  search = '',
  limit = 100,
  offset = 0,
): Promise<teammanager.ListTeamsResponse> {
  if (!MOCK_MODE) {
    return appClient.teammanager.ListTeams({
      Search: search,
      Limit: limit,
      Offset: offset,
    })
  }

  let items = [...mockPublicTeams]
  const q = search.trim().toLowerCase()
  if (q) {
    items = items.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.slug.toLowerCase().includes(q) ||
        (t.description ?? '').toLowerCase().includes(q),
    )
  }
  const total = items.length
  return {
    teams: items.slice(offset, offset + limit),
    total,
  }
}

export async function listPublicOrganizations(): Promise<teammanager.ListOrganizationsResponse> {
  if (!MOCK_MODE) {
    return appClient.teammanager.ListApprovedOrganizations()
  }
  return { organizations: [...mockPublicOrganizations] }
}
