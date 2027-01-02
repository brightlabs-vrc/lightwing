import { appClient, safeLocalStorageGet, safeLocalStorageSet } from './api'
import { MOCK_MODE } from './mock-mode'
import type { auth, eventmanager, teammanager } from './client'
import type { ClassTier, EventStatus, EventTag, EventOwnerType, SiteRole } from '../types'

const now = new Date().toISOString()

// Rich initial mock members
const mockEventMembers: eventmanager.EventMemberView[] = [
  { userId: 'mock-user-1', name: 'Thunder Bolt', slug: '', image: '', siteRole: 'USER', classTier: 'OP', teamId: '', teamName: '', teamSlug: '', rosterRole: '' },
  { userId: 'mock-user-2', name: 'Shadow Runner', slug: '', image: '', siteRole: 'USER', classTier: 'G3', teamId: '', teamName: '', teamSlug: '', rosterRole: '' },
  { userId: 'mock-user-3', name: 'Swift Galloper', slug: '', image: '', siteRole: 'USER', classTier: 'G1', teamId: '', teamName: '', teamSlug: '', rosterRole: '' },
]

// Rich initial mock race events
const mockRaceEventsList = [
  {
    id: 'race_mock_101',
    name: 'Inaugural Mile Sprint',
    sequence: 1,
    distanceMeters: 1600,
    trackType: 'Turf',
    location: 'Kyoto Racecourse',
    scoringType: 1,
    grade: 'OP',
    classRestriction: 'OP',
    startsAt: null,
    endsAt: null,
    participantLimit: null,
    members: [],
  },
  {
    id: 'race_mock_102',
    name: 'Derby Classic',
    sequence: 2,
    distanceMeters: 2400,
    trackType: 'Dirt',
    location: 'Tokyo Racecourse',
    scoringType: 1,
    grade: 'GIII',
    classRestriction: 'G1',
    startsAt: now,
    endsAt: null, // Ongoing
    participantLimit: null,
    members: [
      { userId: 'mock-user-1', name: 'Thunder Bolt', classTier: 'OP' },
      { userId: 'mock-user-2', name: 'Shadow Runner', classTier: 'G3' },
    ],
  },
] as unknown as (eventmanager.RaceEventView & { members: eventmanager.RaceEventMemberView[] })[]

// Rich initial mock race results.
// Field mapping: gateNumber=Draw, finishTime=Finish Time,
// margin=Distance Behind, passingOrder=Passing Order, final3F=Final 3F.
// Key is raceId
let mockRaceResultsMap = new Map<string, eventmanager.RaceResultView[]>(([
  [
    'race_mock_102',
    [
      {
        id: 'res_mock_201',
        raceEventId: 'race_mock_102',
        userId: 'mock-user-1',
        position: 1,
        points: 10,
        gateNumber: 4,
        finishTime: '1:32.1',
        margin: '—',
        passingOrder: '3-2-1',
        final3F: '34.5',
        resultStatus: null,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'res_mock_202',
        raceEventId: 'race_mock_102',
        userId: 'mock-user-2',
        position: 2,
        points: 6,
        gateNumber: 7,
        finishTime: '1:32.4',
        margin: '2 lengths',
        passingOrder: '1-1-2',
        final3F: '35.0',
        resultStatus: null,
        createdAt: now,
        updatedAt: now,
      },
    ],
  ],
] as unknown as [string, eventmanager.RaceResultView[]][]))



const RESULTS_LOCAL_STORAGE_KEY = 'lightwing:mock:race_results'

function saveMockResults() {
  const obj: Record<string, eventmanager.RaceResultView[]> = {}
  mockRaceResultsMap.forEach((val, key) => {
    obj[key] = val
  })
  safeLocalStorageSet(RESULTS_LOCAL_STORAGE_KEY, JSON.stringify(obj))
}

function loadMockResults() {
  const stored = safeLocalStorageGet(RESULTS_LOCAL_STORAGE_KEY)
  if (stored) {
    try {
      const parsed = JSON.parse(stored)
      for (const [key, val] of Object.entries(parsed)) {
        mockRaceResultsMap.set(key, val as eventmanager.RaceResultView[])
      }
    } catch {
      // ignore
    }
  }
}

let mockRaceMembersMap = new Map<string, eventmanager.RaceEventMemberView[]>([
  [
    'race_mock_102',
    [
      { userId: 'mock-user-1', name: 'Thunder Bolt', classTier: 'OP', teamId: '', teamName: '', teamSlug: '', rosterRole: '' },
      { userId: 'mock-user-2', name: 'Shadow Runner', classTier: 'G3', teamId: '', teamName: '', teamSlug: '', rosterRole: '' },
    ],
  ],
])

let mockEvents = [
  {
    id: 'evt_mock_001',
    name: 'Summer Sprint Invitational',
    description: 'Mock event used for admin UI layout testing.',
    ownerType: 'ORGANIZATION',
    organizationId: 'org_mock_urs',
    ownerUserId: null,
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
    raceEvents: mockRaceEventsList,
    members: mockEventMembers,
    schedules: [],
    pointsOverview: [
      { userId: 'mock-user-1', name: 'Thunder Bolt', points: 10, resultStatus: null },
      { userId: 'mock-user-2', name: 'Shadow Runner', points: 6, resultStatus: null },
      { userId: 'mock-user-3', name: 'Swift Galloper', points: 0, resultStatus: null },
    ],
    ladderOverview: null,
    createdAt: now,
    updatedAt: now,
  },
  {
    id: 'evt_mock_002',
    name: 'Mock Championship Finals',
    description: 'Finals preview event for dashboard prototyping.',
    ownerType: 'USER',
    organizationId: null,
    ownerUserId: 'mock-admin-1',
    status: 'DRAFT',
    tag: 'COMMUNITY',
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
    members: [
      { userId: 'mock-user-1', name: 'Thunder Bolt', classTier: 'OP' },
      { userId: 'mock-user-2', name: 'Shadow Runner', classTier: 'G3' },
    ],
    schedules: [],
    pointsOverview: null,
    ladderOverview: [
      { userId: 'mock-user-1', name: 'Thunder Bolt', elo: 1200, wins: 0, losses: 0, rank: 1 },
      { userId: 'mock-user-2', name: 'Shadow Runner', elo: 1200, wins: 0, losses: 0, rank: 2 },
    ],
    createdAt: now,
    updatedAt: now,
  },
] as unknown as eventmanager.EventDetail[]

let mockTeamsList = [
  {
    id: 'org_mock_urs',
    name: 'URS Mock Team',
    slug: 'urs-mock-team',
    logo: null,
    stats: {
      rankingAverage: 4.5,
      pointsAverage: 88.0,
      seasonRank: 2,
      averagePointsPerEvent: 12.5,
    },
    administratorSlotsRemaining: 2,
    members: [
      { userId: 'mock-admin-1', name: 'Mock Admin', role: 'administrator' },
      { userId: 'mock-user-1', name: 'Thunder Bolt', role: 'member' },
    ],
  }
] as unknown as teammanager.Team[]

const mockUserProfiles = new Map<string, auth.UserProfile>([
  [
    'mock-admin-1',
    {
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
      teams: [
        {
          organizationId: 'org_mock_urs',
          name: 'URS Mock Team',
          slug: 'urs-mock-team',
          role: 'administrator',
        },
      ],
      createdAt: now,
      updatedAt: now,
    },
  ],
  [
    'mock-user-1',
    {
      id: 'mock-user-1',
      name: 'Thunder Bolt',
      slug: 'thunder-bolt',
      email: 'bolt@lightwing.local',
      image: null,
      biography: 'A rapid competitor on the turf.',
      careerOverview: 'Sprinting specialist.',
      vrchatUsername: null,
      classTier: 'OP',
      siteRole: 'USER',
      teams: [],
      createdAt: now,
      updatedAt: now,
    },
  ],
  [
    'mock-user-2',
    {
      id: 'mock-user-2',
      name: 'Shadow Runner',
      slug: 'shadow-runner',
      email: 'shadow@lightwing.local',
      image: null,
      biography: 'Loves the dirt track racing.',
      careerOverview: 'Dirt mile runs.',
      vrchatUsername: null,
      classTier: 'G3',
      siteRole: 'USER',
      teams: [],
      createdAt: now,
      updatedAt: now,
    },
  ],
  [
    'mock-user-3',
    {
      id: 'mock-user-3',
      name: 'Swift Galloper',
      slug: 'swift-galloper',
      email: 'gallop@lightwing.local',
      image: null,
      biography: 'A high tier challenger.',
      careerOverview: 'Championship titles in major races.',
      vrchatUsername: null,
      classTier: 'G1',
      siteRole: 'USER',
      teams: [],
      createdAt: now,
      updatedAt: now,
    },
  ],
] as unknown as [string, auth.UserProfile][])

export function hydrateEventRaceEvents(event: eventmanager.EventDetail): eventmanager.EventDetail {
  const hydratedRaces = event.raceEvents.map((race) => ({
    ...race,
    members: mockRaceMembersMap.get(race.id) ?? [],
  }))
  return {
    ...event,
    raceEvents: hydratedRaces as any,
  }
}

export function hydrateRaceEvent(eventId: string, race: eventmanager.RaceEventView): eventmanager.RaceEventDetail {
  return {
    id: race.id,
    eventId,
    name: race.name,
    sequence: race.sequence,
    distanceMeters: race.distanceMeters,
    trackType: race.trackType,
    location: race.location,
    scoringType: race.scoringType,
    grade: race.grade,
    classRestriction: race.classRestriction,
    startsAt: race.startsAt,
    endsAt: race.endsAt,
    participantLimit: race.participantLimit ?? null,
    maxMembersPerTeam: race.maxMembersPerTeam ?? null,
    createdAt: now,
    updatedAt: now,
    members: mockRaceMembersMap.get(race.id) ?? [],
  }
}

export async function listAdminEvents(
  organizationId?: string,
  classRestriction?: ClassTier,
  limit?: number,
  offset?: number,
  status?: EventStatus,
  tag?: EventTag,
  includeDeleted?: boolean,
): Promise<{ events: eventmanager.EventListItem[]; total: number }> {
  if (!MOCK_MODE) {
    return appClient.eventmanager.ListEvents({
      OrganizationID: organizationId ?? '',
      ClassRestriction: classRestriction ?? '',
      Status: status ?? '',
      Tag: tag ?? '',
      IncludeDeleted: includeDeleted ?? false,
      IncludeDrafts: true,
      Limit: limit ?? 0,
      Offset: offset ?? 0,
    })
  }

  let events: eventmanager.EventListItem[] = mockEvents.map((e) => ({
    id: e.id,
    name: e.name,
    description: e.description ?? '',
    bannerUrl: e.bannerUrl ?? '',
    ownerType: e.ownerType,
    organizationId: e.organizationId ?? '',
    ownerUserId: e.ownerUserId ?? '',
    ownerName: e.ownerName ?? '',
    ownerSlug: e.ownerSlug ?? '',
    ownerLogo: e.ownerLogo ?? '',
    status: e.status,
    tag: e.tag ?? 'OFFICIAL',
    deletedAt: e.deletedAt ?? '',
    scoringType: e.scoringType,
    scoringTypeLabel: e.scoringTypeLabel,
    classRestriction: e.classRestriction ?? '',
    minRating: (e as any).minRating ?? 0,
    granularParticipation: e.granularParticipation,
    signupsLocked: e.signupsLocked,
    scheduledAt: e.scheduledAt ?? '',
    participantLimit: e.participantLimit ?? 0,
    maxConcurrentRaceParticipations: e.maxConcurrentRaceParticipations ?? 0,
    isTeamEvent: e.isTeamEvent ?? false,
    maxPrimaryRosterSize: e.maxPrimaryRosterSize ?? 0,
    maxBackupRosterSize: e.maxBackupRosterSize ?? 0,
    teamCount: e.teams?.length ?? 0,
    raceCount: e.raceEvents.length,
    memberCount: e.members.length,
    createdAt: e.createdAt,
    updatedAt: e.updatedAt,
  }))

  if (organizationId) {
    events = events.filter((e) => e.organizationId === organizationId)
  }
  if (classRestriction) {
    events = events.filter((e) => e.classRestriction === classRestriction)
  }
  if (status) {
    events = events.filter((e) => e.status === status)
  } else if (!includeDeleted) {
    events = events.filter((e) => e.status !== 'PENDING_DELETION')
  }
  if (tag) {
    events = events.filter((e) => e.tag === tag)
  }

  const total = events.length
  if (offset !== undefined) {
    events = events.slice(offset)
  }
  if (limit !== undefined) {
    events = events.slice(0, limit)
  }

  return { events, total }
}

export async function getAdminEvent(eventId: string): Promise<eventmanager.EventDetail> {
  if (!MOCK_MODE) {
    return appClient.eventmanager.GetEvent(eventId)
  }

  const stored = safeLocalStorageGet('lightwing:mock:public_events')
  let event: eventmanager.EventDetail | undefined
  if (stored) {
    try {
      const publicEvents = JSON.parse(stored)
      event = publicEvents.find((evt: any) => evt.id === eventId)
    } catch {
      // ignore
    }
  }

  if (!event) {
    event = mockEvents.find((evt) => evt.id === eventId)
  }

  if (!event) {
    throw new Error('Mock event not found')
  }
  return hydrateEventRaceEvents(event)
}

export async function updateAdminEventStatus(
  eventId: string,
  params: { status?: EventStatus; tag?: EventTag },
  authorization: string,
): Promise<eventmanager.EventDetail> {
  if (!MOCK_MODE) {
    return appClient.eventmanager.SetEventStatus({
      id: eventId,
      status: params.status ?? '',
      tag: params.tag ?? '',
    })
  }

  mockEvents = mockEvents.map((event) =>
    event.id === eventId
      ? {
          ...event,
          ...(params.status ? { status: params.status } : {}),
          ...(params.tag ? { tag: params.tag } : {}),
          ...(params.status === 'PENDING_DELETION'
            ? { deletedAt: new Date().toISOString() }
            : params.status
            ? { deletedAt: '' }
            : {}),
          updatedAt: new Date().toISOString(),
        }
      : event,
  )

  const updated = mockEvents.find((event) => event.id === eventId)
  if (!updated) {
    throw new Error('Mock event not found')
  }

  return updated
}

export async function deleteAdminEvent(
  eventId: string,
  authorization: string,
  permanent?: boolean,
): Promise<{ deleted: boolean }> {
  if (!MOCK_MODE) {
    return appClient.eventmanager.DeleteEvent({
      ID: eventId,
      Permanent: permanent ?? false,
    })
  }

  const existing = mockEvents.find((e) => e.id === eventId)
  if (!existing) {
    throw new Error('Mock event not found')
  }

  if (permanent || existing.status === 'PENDING_DELETION') {
    mockEvents = mockEvents.filter((e) => e.id !== eventId)
  } else {
    mockEvents = mockEvents.map((e) =>
      e.id === eventId
        ? {
            ...e,
            status: 'PENDING_DELETION' as EventStatus,
            deletedAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          }
        : e,
    )
  }

  return { deleted: true }
}

export async function restoreAdminEvent(
  eventId: string,
  authorization: string,
): Promise<eventmanager.EventDetail> {
  if (!MOCK_MODE) {
    return appClient.eventmanager.RestoreEvent({
      id: eventId,
    })
  }

  mockEvents = mockEvents.map((e) =>
    e.id === eventId
      ? {
          ...e,
          status: 'PENDING' as EventStatus,
          deletedAt: '',
          updatedAt: new Date().toISOString(),
        }
      : e,
  )

  const updated = mockEvents.find((e) => e.id === eventId)
  if (!updated) {
    throw new Error('Mock event not found')
  }

  return updated
}

export async function setEventSignupsLocked(
  eventId: string,
  locked: boolean,
  authorization: string,
): Promise<eventmanager.EventDetail> {
  console.log("setEventSignupsLocked called", eventId, locked, "MOCK_MODE:", MOCK_MODE);
  if (!MOCK_MODE) {
    return appClient.eventmanager.SetEventSignupsLocked({
      eventId,
      locked,
    })
  }

  mockEvents = mockEvents.map((event) =>
    event.id === eventId ? { ...event, signupsLocked: locked, updatedAt: new Date().toISOString() } : event,
  )

  let publicEvents = []
  const stored = safeLocalStorageGet('lightwing:mock:public_events')
  if (stored) {
    try {
      publicEvents = JSON.parse(stored)
    } catch {
      // ignore
    }
  } else {
    publicEvents = JSON.parse(JSON.stringify(mockEvents))
  }

  const pubEvtIndex = publicEvents.findIndex((e: any) => e.id === eventId)
  console.log("pubEvtIndex found in mockPublicEvents stored data:", pubEvtIndex);
  if (pubEvtIndex !== -1) {
    publicEvents[pubEvtIndex] = {
      ...publicEvents[pubEvtIndex],
      signupsLocked: locked,
      updatedAt: new Date().toISOString()
    }
    safeLocalStorageSet('lightwing:mock:public_events', JSON.stringify(publicEvents))
  }

  const updated = mockEvents.find((event) => event.id === eventId)
  if (!updated) {
    throw new Error('Mock event not found')
  }

  return updated
}

export async function updateAdminEvent(
  eventId: string,
  params: {
    name?: string
    description?: string | null
    bannerUrl?: string | null
    classRestriction?: ClassTier | null
    minRating?: number | null
    scoringRulesMode?: string | null
    customScoringTables?: any | null
    scheduledAt?: string | null
    participantLimit?: number | null
    maxConcurrentRaceParticipations?: number | null
    maxPrimaryRosterSize?: number | null
    maxBackupRosterSize?: number | null
  },
  authorization: string,
): Promise<eventmanager.EventDetail> {
  if (!MOCK_MODE) {
    return appClient.eventmanager.UpdateEvent({
      id: eventId,
      name: params.name,
      description: params.description,
      bannerUrl: params.bannerUrl,
      classRestriction: params.classRestriction,
      minRating: params.minRating,
      scoringRulesMode: params.scoringRulesMode,
      customScoringTables: params.customScoringTables,
      scheduledAt: params.scheduledAt,
      participantLimit: params.participantLimit,
      maxConcurrentRaceParticipations: params.maxConcurrentRaceParticipations,
      maxPrimaryRosterSize: params.maxPrimaryRosterSize,
      maxBackupRosterSize: params.maxBackupRosterSize,
    } as unknown as eventmanager.UpdateEventRequest)
  }

  mockEvents = mockEvents.map((evt) => {
    if (evt.id === eventId) {
      return {
        ...evt,
        name: params.name ?? evt.name,
        description: params.description !== undefined ? params.description : evt.description,
        bannerUrl: params.bannerUrl !== undefined ? params.bannerUrl : evt.bannerUrl,
        classRestriction: params.classRestriction !== undefined ? params.classRestriction : evt.classRestriction,
        minRating: params.minRating !== undefined ? params.minRating : (evt as any).minRating ?? null,
        scoringRulesMode: params.scoringRulesMode !== undefined ? params.scoringRulesMode : evt.scoringRulesMode,
        customScoringTables: params.customScoringTables !== undefined ? params.customScoringTables : evt.customScoringTables,
        scheduledAt: params.scheduledAt !== undefined ? params.scheduledAt : evt.scheduledAt,
        participantLimit: params.participantLimit !== undefined ? params.participantLimit : evt.participantLimit,
        maxConcurrentRaceParticipations: params.maxConcurrentRaceParticipations !== undefined ? params.maxConcurrentRaceParticipations : evt.maxConcurrentRaceParticipations,
        maxPrimaryRosterSize: params.maxPrimaryRosterSize !== undefined ? params.maxPrimaryRosterSize : evt.maxPrimaryRosterSize,
        maxBackupRosterSize: params.maxBackupRosterSize !== undefined ? params.maxBackupRosterSize : evt.maxBackupRosterSize,
        updatedAt: new Date().toISOString(),
      } as unknown as eventmanager.EventDetail
    }
    return evt
  })

  let publicEvents = []
  const stored = safeLocalStorageGet('lightwing:mock:public_events')
  if (stored) {
    try {
      publicEvents = JSON.parse(stored)
    } catch {
      // ignore
    }
  } else {
    publicEvents = JSON.parse(JSON.stringify(mockEvents))
  }

  const pubEvtIndex = publicEvents.findIndex((e: any) => e.id === eventId)
  if (pubEvtIndex !== -1) {
    publicEvents[pubEvtIndex] = {
      ...publicEvents[pubEvtIndex],
      name: params.name ?? publicEvents[pubEvtIndex].name,
      description: params.description !== undefined ? params.description : publicEvents[pubEvtIndex].description,
      classRestriction: params.classRestriction !== undefined ? params.classRestriction : publicEvents[pubEvtIndex].classRestriction,
      minRating: params.minRating !== undefined ? params.minRating : publicEvents[pubEvtIndex].minRating ?? null,
      scoringRulesMode: params.scoringRulesMode !== undefined ? params.scoringRulesMode : publicEvents[pubEvtIndex].scoringRulesMode,
      customScoringTables: params.customScoringTables !== undefined ? params.customScoringTables : publicEvents[pubEvtIndex].customScoringTables,
      updatedAt: new Date().toISOString()
    }
    safeLocalStorageSet('lightwing:mock:public_events', JSON.stringify(publicEvents))
  }

  return getAdminEvent(eventId)
}

export async function createAdminEvent(
  params: {
    name: string
    description?: string | null
    bannerUrl?: string | null
    ownerType: EventOwnerType
    organizationId?: string | null
    ownerUserId?: string | null
    tag?: EventTag | null
    scoringType: number
    classRestriction?: ClassTier | null
    minRating?: number | null
    granularParticipation?: boolean
    scoringRulesMode?: string | null
    customScoringTables?: any | null
    scheduledAt?: string | null
    participantLimit?: number | null
    maxConcurrentRaceParticipations?: number | null
    isTeamEvent?: boolean
    maxPrimaryRosterSize?: number | null
    maxBackupRosterSize?: number | null
  },
  authorization: string,
): Promise<eventmanager.EventDetail> {
  if (!MOCK_MODE) {
    return appClient.eventmanager.CreateEvent({
      name: params.name,
      description: params.description ?? null,
      bannerUrl: params.bannerUrl ?? null,
      ownerType: params.ownerType,
      organizationId: params.organizationId ?? null,
      ownerUserId: params.ownerUserId ?? null,
      scoringType: params.scoringType as number,
      classRestriction: params.classRestriction ?? null,
      minRating: params.minRating ?? null,
      granularParticipation: params.granularParticipation ?? false,
      scoringRulesMode: params.scoringRulesMode ?? null,
      customScoringTables: params.customScoringTables ?? null,
      scheduledAt: params.scheduledAt ?? null,
      participantLimit: params.participantLimit ?? null,
      maxConcurrentRaceParticipations: params.maxConcurrentRaceParticipations ?? null,
      isTeamEvent: params.isTeamEvent ?? false,
      maxPrimaryRosterSize: params.maxPrimaryRosterSize ?? null,
      maxBackupRosterSize: params.maxBackupRosterSize ?? null,
    } as unknown as eventmanager.CreateEventRequest)
  }

  const id = `evt_mock_${Math.floor(Math.random() * 10000)}`
  const newEvent = {
    id,
    name: params.name,
    description: params.description ?? null,
    ownerType: params.ownerType,
    organizationId: params.organizationId ?? null,
    ownerUserId: params.ownerUserId ?? null,
    status: 'DRAFT',
    scoringType: params.scoringType,
    scoringTypeLabel: params.scoringType === 1 ? 'points-based' : 'ladder-elo',
    scoringRulesMode: params.scoringType === 1 ? (params.scoringRulesMode ?? 'STANDARD') : null,
    customScoringTables: params.scoringType === 1 ? (params.customScoringTables ?? null) : null,
    classRestriction: params.classRestriction ?? null,
    minRating: params.minRating ?? null,
    granularParticipation: params.granularParticipation ?? false,
    signupsLocked: false,
    scheduledAt: params.scheduledAt ?? null,
    participantLimit: params.participantLimit ?? null,
    maxConcurrentRaceParticipations: params.maxConcurrentRaceParticipations ?? null,
    isTeamEvent: params.isTeamEvent ?? false,
    maxPrimaryRosterSize: params.maxPrimaryRosterSize ?? null,
    maxBackupRosterSize: params.maxBackupRosterSize ?? null,
    raceEvents: [],
    members: [],
    teams: [],
    schedules: [],
    pointsOverview: params.scoringType === 1 ? [] : null,
    teamPointsOverview: params.scoringType === 1 && params.isTeamEvent ? [] : undefined,
    ladderOverview: params.scoringType === 2 ? [] : null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  } as unknown as eventmanager.EventDetail

  mockEvents.unshift(newEvent)
  return newEvent
}

// -----------------------------------------------------------------------------
// RACE EVENT METHODS
// -----------------------------------------------------------------------------

export async function listRaceEvents(eventId: string): Promise<{ races: eventmanager.RaceEventDetail[] }> {
  if (!MOCK_MODE) {
    return appClient.eventmanager.ListRaceEvents({ EventID: eventId })
  }

  const event = mockEvents.find((evt) => evt.id === eventId)
  if (!event) {
    throw new Error('Mock event not found')
  }

  const mappedRaces: eventmanager.RaceEventDetail[] = event.raceEvents.map((race) => hydrateRaceEvent(event.id, race))
  return { races: mappedRaces }
}

export async function getRaceEvent(eventId: string, raceId: string): Promise<eventmanager.RaceEventDetail> {
  if (!MOCK_MODE) {
    return appClient.eventmanager.GetRaceEvent({ EventID: eventId, RaceID: raceId })
  }

  const event = mockEvents.find((evt) => evt.id === eventId)
  if (!event) {
    throw new Error('Mock event not found')
  }

  const race = event.raceEvents.find((r) => r.id === raceId)
  if (!race) {
    throw new Error('Mock race not found')
  }

  return hydrateRaceEvent(eventId, race)
}

export async function createRaceEvent(
  eventId: string,
  params: {
    name: string
    sequence?: number
    distanceMeters: number
    trackType: string
    location: string
    startsAt?: string | null
    endsAt?: string | null
    classRestriction?: ClassTier | null
    scoringType?: number | null
    grade?: string | null
    participantLimit?: number | null
    maxMembersPerTeam?: number | null
  },
  authorization: string,
): Promise<eventmanager.RaceEventDetail> {
  if (!MOCK_MODE) {
    return appClient.eventmanager.CreateRaceEvent({
      eventId,
      name: params.name,
      sequence: params.sequence ?? null,
      distanceMeters: params.distanceMeters,
      trackType: params.trackType,
      location: params.location,
      startsAt: params.startsAt ?? null,
      endsAt: params.endsAt ?? null,
      classRestriction: params.classRestriction ?? null,
      scoringType: params.scoringType ?? null,
      grade: params.grade ?? null,
      participantLimit: params.participantLimit ?? null,
      maxMembersPerTeam: params.maxMembersPerTeam ?? null,
    } as unknown as eventmanager.CreateRaceEventRequest)
  }

  const event = mockEvents.find((evt) => evt.id === eventId)
  let nextSeq = 1
  if (event && event.raceEvents.length > 0) {
    const maxSeq = Math.max(...event.raceEvents.map((r) => r.sequence))
    nextSeq = maxSeq + 1
  }

  const id = `race_mock_${Math.floor(Math.random() * 10000)}`
  const newRace = {
    id,
    name: params.name,
    sequence: params.sequence !== undefined ? params.sequence : nextSeq,
    distanceMeters: params.distanceMeters,
    trackType: params.trackType,
    location: params.location,
    scoringType: params.scoringType ?? null,
    grade: params.grade ?? null,
    classRestriction: params.classRestriction ?? null,
    startsAt: params.startsAt ?? null,
    endsAt: params.endsAt ?? null,
    participantLimit: params.participantLimit ?? null,
    maxMembersPerTeam: params.maxMembersPerTeam ?? null,
    members: [],
  } as unknown as eventmanager.RaceEventView

  mockEvents = mockEvents.map((evt) => {
    if (evt.id === eventId) {
      return {
        ...evt,
        raceEvents: [...evt.raceEvents, newRace].sort((a, b) => a.sequence - b.sequence),
      }
    }
    return evt
  })

  return hydrateRaceEvent(eventId, newRace)
}

export async function reorderRaceEvents(
  eventId: string,
  orderedRaceIds: string[],
  authorization: string,
): Promise<{ races: eventmanager.RaceEventDetail[] }> {
  if (!MOCK_MODE) {
    return appClient.eventmanager.ReorderRaceEvents({
      eventId,
      orderedRaceIds,
    })
  }

  const eventIndex = mockEvents.findIndex((evt) => evt.id === eventId)
  if (eventIndex === -1) {
    throw new Error('Mock event not found')
  }

  const event = mockEvents[eventIndex]

  const reordered: eventmanager.RaceEventView[] = []
  for (let i = 0; i < orderedRaceIds.length; i++) {
    const raceId = orderedRaceIds[i]
    const found = event.raceEvents.find((r) => r.id === raceId)
    if (found) {
      reordered.push({
        ...found,
        sequence: i + 1,
      })
    }
  }

  mockEvents[eventIndex] = {
    ...event,
    raceEvents: reordered,
  }

  return { races: reordered.map((r) => hydrateRaceEvent(eventId, r)) }
}

export async function updateRaceEvent(
  eventId: string,
  raceId: string,
  params: {
    name?: string
    sequence?: number
    distanceMeters?: number
    trackType?: string
    location?: string
    startsAt?: string | null
    endsAt?: string | null
    classRestriction?: ClassTier | null
    scoringType?: number | null
    grade?: string | null
    participantLimit?: number | null
    maxMembersPerTeam?: number | null
  },
  authorization: string,
): Promise<eventmanager.RaceEventDetail> {
  if (!MOCK_MODE) {
    return appClient.eventmanager.UpdateRaceEvent({
      eventId,
      raceId,
      ...params,
    } as unknown as eventmanager.UpdateRaceEventRequest)
  }

  let updatedRace: eventmanager.RaceEventView | null = null

  mockEvents = mockEvents.map((evt) => {
    if (evt.id === eventId) {
      const updatedRaceEvents = evt.raceEvents.map((race) => {
        if (race.id === raceId) {
          updatedRace = {
            ...race,
            name: params.name ?? race.name,
            sequence: params.sequence ?? race.sequence,
            distanceMeters: params.distanceMeters ?? race.distanceMeters,
            trackType: params.trackType ?? race.trackType,
            location: params.location ?? race.location,
            startsAt: params.startsAt === undefined ? race.startsAt : params.startsAt,
            endsAt: params.endsAt === undefined ? race.endsAt : params.endsAt,
            classRestriction: params.classRestriction === undefined ? race.classRestriction : params.classRestriction,
            scoringType: params.scoringType === undefined ? race.scoringType : params.scoringType,
            grade: params.grade === undefined ? race.grade : params.grade,
            participantLimit: params.participantLimit === undefined ? race.participantLimit : params.participantLimit,
            maxMembersPerTeam: params.maxMembersPerTeam === undefined ? race.maxMembersPerTeam : params.maxMembersPerTeam,
          } as unknown as eventmanager.RaceEventView
          return updatedRace!
        }
        return race
      })
      return {
        ...evt,
        raceEvents: updatedRaceEvents.sort((a, b) => a.sequence - b.sequence),
      }
    }
    return evt
  })

  const finalRace = updatedRace as eventmanager.RaceEventView | null
  if (!finalRace) {
    throw new Error('Race event not found in mocks')
  }

  // Persist updated mock events back to localStorage if available to persist across visual test reloads
  const stored = safeLocalStorageGet('lightwing:mock:public_events')
  if (stored) {
    try {
      const publicEvents = JSON.parse(stored)
      const idx = publicEvents.findIndex((e: any) => e.id === eventId)
      if (idx !== -1) {
        publicEvents[idx].raceEvents = mockEvents.find((e) => e.id === eventId)?.raceEvents ?? []
        publicEvents[idx].updatedAt = new Date().toISOString()
        safeLocalStorageSet('lightwing:mock:public_events', JSON.stringify(publicEvents))
      }
    } catch {
      // ignore
    }
  }

  return hydrateRaceEvent(eventId, finalRace)
}

export async function deleteRaceEvent(
  eventId: string,
  raceId: string,
  authorization: string,
): Promise<{ deleted: boolean }> {
  if (!MOCK_MODE) {
    return appClient.eventmanager.DeleteRaceEvent({
      eventId,
      raceId,
    })
  }

  mockEvents = mockEvents.map((evt) => {
    if (evt.id === eventId) {
      return {
        ...evt,
        raceEvents: evt.raceEvents.filter((r) => r.id !== raceId),
      }
    }
    return evt
  })

  mockRaceResultsMap.delete(raceId)
  saveMockResults()

  return { deleted: true }
}

// -----------------------------------------------------------------------------
// RACE RESULTS METHODS
// -----------------------------------------------------------------------------

export async function listRaceResults(
  eventId: string,
  raceId: string,
): Promise<{ results: eventmanager.RaceResultView[] }> {
  if (!MOCK_MODE) {
    return appClient.eventmanager.ListRaceResults({ EventID: eventId, RaceID: raceId })
  }

  loadMockResults()
  const results = mockRaceResultsMap.get(raceId) ?? []
  return { results }
}

export async function assignRaceResult(
  eventId: string,
  raceId: string,
  userId: string,
  params: {
    position?: number | null
    points: number
    gateNumber?: number | null
    finishTime?: string | null
    margin?: string | null
    passingOrder?: string | null
    final3F?: string | null
    resultStatus?: string | null
    clearPosition?: boolean
    clearStatus?: boolean
  },
  authorization: string,
): Promise<eventmanager.RaceResultView> {
  if (!MOCK_MODE) {
    return appClient.eventmanager.AssignRaceResult({
      eventId,
      raceId,
      userId,
      position: params.position,
      points: params.points,
      gateNumber: params.gateNumber,
      finishTime: params.finishTime,
      margin: params.margin,
      passingOrder: params.passingOrder,
      final3F: params.final3F,
      resultStatus: params.resultStatus ?? null,
      clearPosition: params.clearPosition ?? false,
      clearStatus: params.clearStatus ?? false,
    } as unknown as eventmanager.AssignRaceResultRequest)
  }

  loadMockResults()
  const existing = mockRaceResultsMap.get(raceId) ?? []
  const existingResult = existing.find((r) => r.userId === userId)

  const updatedResult = {
    id: existingResult?.id ?? `res_mock_${Math.floor(Math.random() * 10000)}`,
    raceEventId: raceId,
    userId,
    position: params.position ?? null,
    points: params.points,
    gateNumber: params.gateNumber ?? null,
    finishTime: params.finishTime ?? null,
    margin: params.margin ?? null,
    passingOrder: params.passingOrder ?? null,
    final3F: params.final3F ?? null,
    resultStatus: params.resultStatus ?? null,
    createdAt: existingResult?.createdAt ?? now,
    updatedAt: now,
  } as unknown as eventmanager.RaceResultView

  const updatedList = existingResult
    ? existing.map((r) => (r.userId === userId ? updatedResult : r))
    : [...existing, updatedResult]

  mockRaceResultsMap.set(raceId, updatedList)
  recomputeMockOverview(eventId)
  saveMockResults()

  return updatedResult
}

export async function replaceRaceResults(
  eventId: string,
  raceId: string,
  results: eventmanager.RaceResultInput[],
  authorization: string,
): Promise<{ results: eventmanager.RaceResultView[] }> {
  if (!MOCK_MODE) {
    return appClient.eventmanager.ReplaceRaceResults({
      eventId,
      raceId,
      results,
    })
  }

  loadMockResults()
  const updatedList: eventmanager.RaceResultView[] = results.map((r, i) => ({
    id: `res_mock_${Math.floor(Math.random() * 10000)}`,
    raceEventId: raceId,
    userId: r.userId,
    position: r.position ?? null,
    points: r.points ?? 0,
    gateNumber: r.gateNumber ?? null,
    finishTime: r.finishTime ?? null,
    margin: r.margin ?? null,
    passingOrder: r.passingOrder ?? null,
    final3F: r.final3F ?? null,
    resultStatus: r.resultStatus ?? null,
    createdAt: now,
    updatedAt: now,
  }))

  mockRaceResultsMap.set(raceId, updatedList)
  recomputeMockOverview(eventId)
  saveMockResults()

  return { results: updatedList }
}

export async function mergeRaceResults(
  eventId: string,
  raceId: string,
  results: eventmanager.RaceResultInput[],
  authorization: string,
): Promise<{ results: eventmanager.RaceResultView[] }> {
  if (!MOCK_MODE) {
    return appClient.eventmanager.MergeRaceResults({
      eventId,
      raceId,
      results,
    })
  }

  loadMockResults()
  const existing = mockRaceResultsMap.get(raceId) ?? []
  const updatedList = [...existing]

  for (const r of results) {
    const idx = updatedList.findIndex((x) => x.userId === r.userId)
    const nextResult: eventmanager.RaceResultView = {
      id: idx >= 0 ? updatedList[idx].id : `res_mock_${Math.floor(Math.random() * 10000)}`,
      raceEventId: raceId,
      userId: r.userId,
      position: r.position ?? null,
      points: r.points ?? 0,
      gateNumber: r.gateNumber ?? null,
      finishTime: r.finishTime ?? null,
      margin: r.margin ?? null,
      passingOrder: r.passingOrder ?? null,
      final3F: r.final3F ?? null,
      resultStatus: r.resultStatus ?? null,
      createdAt: idx >= 0 ? updatedList[idx].createdAt : now,
      updatedAt: now,
    }

    if (idx >= 0) {
      updatedList[idx] = nextResult
    } else {
      updatedList.push(nextResult)
    }
  }

  mockRaceResultsMap.set(raceId, updatedList)
  recomputeMockOverview(eventId)
  saveMockResults()

  return { results: updatedList }
}

export async function deleteRaceResult(
  eventId: string,
  raceId: string,
  userId: string,
  authorization: string,
): Promise<{ deleted: boolean }> {
  if (!MOCK_MODE) {
    return appClient.eventmanager.DeleteRaceResult({
      eventId,
      raceId,
      userId,
    })
  }

  loadMockResults()
  const existing = mockRaceResultsMap.get(raceId) ?? []
  const filtered = existing.filter((r) => r.userId !== userId)
  mockRaceResultsMap.set(raceId, filtered)
  recomputeMockOverview(eventId)
  saveMockResults()

  return { deleted: true }
}

// -----------------------------------------------------------------------------
// EVENT MEMBER OPERATIONS
// -----------------------------------------------------------------------------

export async function addEventMember(
  eventId: string,
  userId: string,
  authorization: string,
): Promise<eventmanager.EventDetail> {
  if (!MOCK_MODE) {
    return appClient.eventmanager.AddEventMember({
      eventId,
      userId,
    })
  }

  const userProfile = mockUserProfiles.get(userId)
  if (!userProfile) {
    throw new Error('Mock user not found. Try "mock-user-1", "mock-user-2", "mock-user-3" or look up.')
  }

  mockEvents = mockEvents.map((evt) => {
    if (evt.id === eventId) {
      const alreadyMember = evt.members.some((m) => m.userId === userId)
      if (alreadyMember) return evt

      const nextMembers: eventmanager.EventMemberView[] = [
        ...evt.members,
        {
          userId: userProfile.id,
          name: userProfile.name,
          slug: userProfile.slug ?? '',
          image: userProfile.image ?? '',
          siteRole: userProfile.siteRole ?? 'USER',
          classTier: userProfile.classTier ?? '',
          teamId: '',
          teamName: '',
          teamSlug: '',
          rosterRole: '',
        },
      ]

      return {
        ...evt,
        members: nextMembers,
      }
    }
    return evt
  })

  recomputeMockOverview(eventId)
  return getAdminEvent(eventId)
}

export async function removeEventMember(
  eventId: string,
  userId: string,
  authorization: string,
): Promise<eventmanager.EventDetail> {
  if (!MOCK_MODE) {
    return appClient.eventmanager.RemoveEventMember({
      EventID: eventId,
      UserID: userId,
    })
  }

  mockEvents = mockEvents.map((evt) => {
    if (evt.id === eventId) {
      return {
        ...evt,
        members: evt.members.filter((m) => m.userId !== userId),
      }
    }
    return evt
  })

  recomputeMockOverview(eventId)
  return getAdminEvent(eventId)
}

export async function upsertEventTeamRoster(
  eventId: string,
  teamId: string,
  primaryUserIds: string[],
  backupUserIds: string[],
  _authorization?: string,
): Promise<eventmanager.EventDetail> {
  if (!MOCK_MODE) {
    return appClient.eventmanager.UpsertEventTeamRoster({
      eventId,
      teamId,
      primaryUserIds,
      backupUserIds,
    })
  }
  return getAdminEvent(eventId)
}

export async function substituteEventTeamMember(
  eventId: string,
  teamId: string,
  incomingUserId: string,
  outgoingUserId?: string | null,
  replaceInUpcomingRaces = true,
  _authorization?: string,
): Promise<eventmanager.EventDetail> {
  if (!MOCK_MODE) {
    return appClient.eventmanager.SubstituteEventTeamMember({
      eventId,
      teamId,
      incomingUserId,
      outgoingUserId: outgoingUserId ?? '',
      replaceInUpcomingRaces,
    })
  }
  return getAdminEvent(eventId)
}

export async function removeEventTeam(
  eventId: string,
  teamId: string,
  _authorization?: string,
): Promise<eventmanager.EventDetail> {
  if (!MOCK_MODE) {
    return appClient.eventmanager.RemoveEventTeam({
      EventID: eventId,
      TeamID: teamId,
    })
  }
  return getAdminEvent(eventId)
}

// -----------------------------------------------------------------------------
// RACE EVENT MEMBER METHODS
// -----------------------------------------------------------------------------

export async function addRaceEventMember(
  eventId: string,
  raceId: string,
  userId: string,
  authorization: string,
): Promise<eventmanager.RaceEventDetail> {
  if (!MOCK_MODE) {
    return appClient.eventmanager.AddRaceEventMember({
      eventId,
      raceId,
      userId,
    })
  }

  const userProfile = mockUserProfiles.get(userId)
  if (!userProfile) {
    throw new Error('Mock user not found')
  }

  const existing = mockRaceMembersMap.get(raceId) ?? []
  if (!existing.some((m) => m.userId === userId)) {
    const nextMembers: eventmanager.RaceEventMemberView[] = [
      ...existing,
      {
        userId: userProfile.id,
        name: userProfile.name,
        classTier: userProfile.classTier ?? '',
        teamId: '',
        teamName: '',
        teamSlug: '',
        rosterRole: '',
      },
    ]
    mockRaceMembersMap.set(raceId, nextMembers)
  }

  const event = mockEvents.find((evt) => evt.id === eventId)
  if (!event) {
    throw new Error('Mock event not found')
  }
  const race = event.raceEvents.find((r) => r.id === raceId)
  if (!race) {
    throw new Error('Mock race not found')
  }

  return hydrateRaceEvent(eventId, race)
}

export async function removeRaceEventMember(
  eventId: string,
  raceId: string,
  userId: string,
  authorization: string,
): Promise<eventmanager.RaceEventDetail> {
  if (!MOCK_MODE) {
    return appClient.eventmanager.RemoveRaceEventMember({
      eventId,
      raceId,
      userId,
    })
  }

  const existing = mockRaceMembersMap.get(raceId) ?? []
  const filtered = existing.filter((m) => m.userId !== userId)
  mockRaceMembersMap.set(raceId, filtered)

  const event = mockEvents.find((evt) => evt.id === eventId)
  if (!event) {
    throw new Error('Mock event not found')
  }
  const race = event.raceEvents.find((r) => r.id === raceId)
  if (!race) {
    throw new Error('Mock race not found')
  }

  return hydrateRaceEvent(eventId, race)
}

export async function listRaceEventMembers(
  eventId: string,
  raceId: string,
): Promise<{ members: eventmanager.RaceEventMemberView[] }> {
  if (!MOCK_MODE) {
    return appClient.eventmanager.ListRaceEventMembers({ EventID: eventId, RaceID: raceId })
  }

  const members = mockRaceMembersMap.get(raceId) ?? []
  return { members }
}

// Helper to compute overall totals for mock event views
function recomputeMockOverview(eventId: string) {
  const event = mockEvents.find((e) => e.id === eventId)
  if (!event) return

  // Accumulate points across all races of this event
  const pointsTotals: Record<string, number> = {}
  const statusTotals: Record<string, string | null> = {}
  for (const race of event.raceEvents) {
    const results = mockRaceResultsMap.get(race.id) ?? []
    for (const res of results) {
      pointsTotals[res.userId] = (pointsTotals[res.userId] ?? 0) + res.points
      if (res.resultStatus === 'DSQ' || res.resultStatus === 'DNF' || res.resultStatus === 'DNS' || res.resultStatus === 'DEFERRED') {
        statusTotals[res.userId] = res.resultStatus
      }
    }
  }

  if (event.scoringType === 1) {
    event.pointsOverview = event.members.map((member) => ({
      userId: member.userId,
      name: member.name,
      slug: member.slug ?? '',
      image: member.image ?? '',
      siteRole: member.siteRole ?? 'USER',
      points: pointsTotals[member.userId] ?? 0,
      teamId: member.teamId ?? '',
      teamName: member.teamName ?? '',
      teamSlug: member.teamSlug ?? '',
      rosterRole: member.rosterRole ?? '',
    })).sort((a, b) => b.points - a.points)
  }
}

// -----------------------------------------------------------------------------
// USER MANAGEMENT METHODS
// -----------------------------------------------------------------------------

export async function listAdminUsers(
  authorization: string,
  search?: string,
  limit?: number,
  offset?: number,
): Promise<{ users: auth.UserProfile[]; total: number }> {
  if (!MOCK_MODE) {
    return appClient.auth.ListUsers({
      Search: search ?? '',
      Limit: limit ?? 0,
      Offset: offset ?? 0,
    })
  }

  let users = Array.from(mockUserProfiles.values())
  if (search) {
    const lower = search.toLowerCase()
    users = users.filter((u) =>
      u.name.toLowerCase().includes(lower) ||
      u.email.toLowerCase().includes(lower) ||
      (u.vrchatUsername && u.vrchatUsername.toLowerCase().includes(lower))
    )
  }
  const total = users.length
  if (offset !== undefined) {
    users = users.slice(offset)
  }
  if (limit !== undefined) {
    users = users.slice(0, limit)
  }
  return { users, total }
}

export async function searchUsers(
  search: string,
  limit = 10,
): Promise<{ users: auth.UserSearchItem[] }> {
  if (!MOCK_MODE) {
    try {
      return await appClient.auth.SearchUsers({
        Search: search,
        Limit: limit,
      })
    } catch (err) {
      const msg = err instanceof Error ? err.message.toLowerCase() : ''
      if (msg.includes('endpoint not found') || msg.includes('not_found') || msg.includes('404')) {
        const fallback = await appClient.auth.ListUsers({
          Search: search,
          Limit: limit,
          Offset: 0,
        })
        return {
          users: (fallback.users || []).map((u) => ({
            id: u.id,
            name: u.name,
            slug: u.slug ?? '',
            image: u.image ?? '',
            vrchatUsername: u.vrchatUsername ?? '',
            classTier: u.classTier ?? '',
          })),
        }
      }
      throw err
    }
  }

  let users = Array.from(mockUserProfiles.values())
  if (search) {
    const lower = search.toLowerCase()
    users = users.filter((u) =>
      u.name.toLowerCase().includes(lower) ||
      (u.slug && u.slug.toLowerCase().includes(lower)) ||
      (u.vrchatUsername && u.vrchatUsername.toLowerCase().includes(lower))
    )
  }
  return {
    users: users.slice(0, limit).map((u) => ({
      id: u.id,
      name: u.name,
      slug: u.slug ?? '',
      image: u.image ?? '',
      vrchatUsername: u.vrchatUsername ?? '',
      classTier: u.classTier ?? '',
    })),
  }
}

export async function getAdminUserProfile(userId: string): Promise<auth.UserProfile> {
  if (!MOCK_MODE) {
    return appClient.auth.GetUser(userId)
  }

  const existing = mockUserProfiles.get(userId)
  if (existing) {
    return existing
  }

  throw new Error(`User ${userId} was not found in mock records`)
}

export async function updateAdminUserSiteRole(
  userId: string,
  siteRole: SiteRole,
  authorization: string,
): Promise<auth.UserProfile> {
  if (!MOCK_MODE) {
    return appClient.auth.SetUserSiteRole({
      id: userId,
      siteRole,
    })
  }

  const existing = mockUserProfiles.get(userId)
  if (!existing) {
    throw new Error(`User ${userId} was not found in mock records`)
  }

  const nextRole: SiteRole = siteRole === 'SITE_ADMIN' ? 'SITE_ADMIN' : 'USER'
  const updated: auth.UserProfile = {
    ...existing,
    siteRole: nextRole,
    updatedAt: new Date().toISOString(),
  }

  mockUserProfiles.set(userId, updated)
  return updated
}

export async function updateAdminUserProfile(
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
      ...params,
    } as unknown as auth.UpdateUserRequest)
  }

  const existing = mockUserProfiles.get(userId)
  if (!existing) {
    throw new Error(`User ${userId} was not found in mock records`)
  }

  const updated: auth.UserProfile = {
    ...existing,
    name: params.name ?? existing.name,
    slug: params.slug ?? existing.slug,
    image: params.image ?? existing.image,
    biography: params.biography ?? existing.biography,
    careerOverview: params.careerOverview ?? existing.careerOverview,
    vrchatUsername: params.vrchatUsername ?? existing.vrchatUsername,
    updatedAt: new Date().toISOString(),
  }

  mockUserProfiles.set(userId, updated)
  return updated
}

const mockOrgClassGrades = new Map<string, Map<string, ClassTier>>()

export async function updateAdminUserClass(
  userId: string,
  organizationId: string,
  classTier: ClassTier | null,
  _authorization: string,
): Promise<{ userId: string; organizationId: string; classTier: ClassTier | null }> {
  if (!MOCK_MODE) {
    const res = await appClient.eventmanager.SetUserClass({
      userId,
      organizationId,
      classTier: classTier ?? '',
    })
    return {
      userId: res.userId,
      organizationId: res.organizationId,
      classTier: (res.classTier || null) as ClassTier | null,
    }
  }

  let orgMap = mockOrgClassGrades.get(organizationId)
  if (!orgMap) {
    orgMap = new Map<string, ClassTier>()
    mockOrgClassGrades.set(organizationId, orgMap)
  }
  if (classTier) {
    orgMap.set(userId, classTier)
  } else {
    orgMap.delete(userId)
  }

  return { userId, organizationId, classTier }
}

export async function listOrgClassGrades(
  organizationId: string,
  search = '',
  limit = 20,
  offset = 0,
): Promise<eventmanager.ListOrgClassesResponse> {
  if (!MOCK_MODE) {
    return appClient.eventmanager.ListOrgClasses({
      OrganizationID: organizationId,
      Search: search,
      Limit: limit,
      Offset: offset,
    })
  }

  const orgMap = mockOrgClassGrades.get(organizationId) ?? new Map<string, ClassTier>()
  const entries: eventmanager.OrgClassEntry[] = []
  for (const [uid, tier] of orgMap.entries()) {
    const u = mockUserProfiles.get(uid)
    const name = u?.vrchatUsername ?? u?.name ?? uid
    const slug = u?.slug ?? ''
    if (search) {
      const lower = search.toLowerCase()
      if (!name.toLowerCase().includes(lower) && !(slug && slug.toLowerCase().includes(lower))) {
        continue
      }
    }
    entries.push({
      userId: uid,
      name,
      slug,
      image: u?.image ?? '',
      classTier: tier,
      updatedAt: new Date().toISOString(),
    })
  }
  return {
    entries: entries.slice(offset, offset + limit),
    total: entries.length,
  }
}

export async function listUserOrgClassGrades(
  userId: string,
): Promise<eventmanager.ListUserOrgClassesResponse> {
  if (!MOCK_MODE) {
    return appClient.eventmanager.ListUserOrgClasses({ UserID: userId })
  }

  const classes: eventmanager.UserOrgClassEntry[] = []
  for (const [orgId, orgMap] of mockOrgClassGrades.entries()) {
    const tier = orgMap.get(userId)
    if (tier) {
      classes.push({
        organizationId: orgId,
        organizationName: orgId,
        organizationSlug: orgId,
        classTier: tier,
        updatedAt: new Date().toISOString(),
      })
    }
  }
  return { classes }
}

// -----------------------------------------------------------------------------
// TEAM MANAGEMENT METHODS
// -----------------------------------------------------------------------------

export async function listAdminTeams(
  search?: string,
  limit?: number,
  offset?: number,
): Promise<{ teams: teammanager.TeamListItem[]; total: number }> {
  if (!MOCK_MODE) {
    return appClient.teammanager.ListTeams({
      Search: search ?? '',
      Limit: limit ?? 0,
      Offset: offset ?? 0,
    })
  }

  let filtered: teammanager.TeamListItem[] = mockTeamsList.map((t) => ({
    id: t.id,
    name: t.name,
    slug: t.slug,
    logo: t.logo ?? '',
    description: t.description ?? '',
    status: t.status ?? 'APPROVED',
    primaryOrganizationId: t.primaryOrganizationId ?? '',
    organizations: t.organizations ?? [],
    administratorSlotsRemaining: t.administratorSlotsRemaining,
    memberCount: t.members.length,
  }))

  if (search) {
    const lower = search.toLowerCase()
    filtered = filtered.filter((t) => t.name.toLowerCase().includes(lower) || t.slug.toLowerCase().includes(lower))
  }

  const total = filtered.length
  if (offset !== undefined) {
    filtered = filtered.slice(offset)
  }
  if (limit !== undefined) {
    filtered = filtered.slice(0, limit)
  }

  return { teams: filtered, total }
}

export async function getAdminTeam(id: string): Promise<teammanager.Team> {
  if (!MOCK_MODE) {
    return appClient.teammanager.GetTeam(id)
  }

  const team = mockTeamsList.find((t) => t.id === id)
  if (!team) {
    throw new Error('Mock team not found')
  }
  return team
}

export async function listAdminOrganizations(search = '', limit = 10, offset = 0) {
  if (!MOCK_MODE) {
    return appClient.teammanager.ListAdminOrganizations({ Search: search, Limit: limit, Offset: offset })
  }
  return { organizations: [], total: 0 }
}

export async function getAdminOrganization(id: string): Promise<teammanager.AdminOrganizationDetail> {
  if (!MOCK_MODE) {
    return appClient.teammanager.GetAdminOrganization(id)
  }
  throw new Error('Not implemented in mock mode')
}

export async function createAdminOrganization(
  params: { name: string; logo?: string | null; discordInvite?: string | null; vrchatGroupId?: string | null },
  _authHeader: string
): Promise<teammanager.AdminOrganizationDetail> {
  if (!MOCK_MODE) {
    return appClient.teammanager.CreateAdminOrganization({
      name: params.name,
      logo: params.logo ?? '',
      description: '',
      discordInvite: params.discordInvite ?? '',
      vrchatGroupId: params.vrchatGroupId ?? '',
    })
  }
  throw new Error('Not implemented in mock mode')
}

export async function updateAdminOrganization(
  id: string,
  params: { name?: string; slug?: string; logo?: string | null; clearLogo?: boolean; description?: string | null; clearDescription?: boolean; discordInvite?: string | null; vrchatGroupId?: string | null },
  _authHeader: string
): Promise<teammanager.AdminOrganizationDetail> {
  if (!MOCK_MODE) {
    return appClient.teammanager.UpdateAdminOrganization({
      id,
      name: params.name ?? '',
      slug: params.slug ?? '',
      logo: params.logo ?? '',
      clearLogo: params.clearLogo ?? false,
      description: params.description ?? '',
      clearDescription: params.clearDescription ?? false,
      discordInvite: params.discordInvite ?? '',
      vrchatGroupId: params.vrchatGroupId ?? '',
    })
  }
  throw new Error('Not implemented in mock mode')
}

export async function updateAdminTeamStats(
  id: string,
  params: {
    rankingAverage?: number | null
    pointsAverage?: number | null
    seasonRank?: number | null
    averagePointsPerEvent?: number | null
  },
  _authorization: string,
): Promise<teammanager.Team> {
  if (!MOCK_MODE) {
    return appClient.teammanager.UpdateTeamStats({
      id,
      ...params,
    } as unknown as teammanager.UpdateTeamStatsRequest)
  }

  const teamIndex = mockTeamsList.findIndex((t) => t.id === id)
  if (teamIndex === -1) throw new Error('Mock team not found')
  const team = mockTeamsList[teamIndex]

  team.stats = {
    ...team.stats,
    rankingAverage: params.rankingAverage ?? team.stats.rankingAverage,
    pointsAverage: params.pointsAverage ?? team.stats.pointsAverage,
    seasonRank: params.seasonRank ?? team.stats.seasonRank,
    averagePointsPerEvent: params.averagePointsPerEvent ?? team.stats.averagePointsPerEvent,
  }

  return team
}

// -----------------------------------------------------------------------------
// APPLICATIONS & ORG MANAGEMENT METHODS
// -----------------------------------------------------------------------------

let mockOrgApplications: teammanager.OrgApplicationView[] = [
  {
    id: 'app_org_001',
    name: 'Horizon Esports',
    slug: 'horizon-esports',
    logo: '',
    orgType: 'ORGANIZATION',
    status: 'PENDING',
    discordInvite: 'https://discord.gg/horizon',
    vrchatGroupId: 'grp_horizon_999',
    submittedByUserId: 'mock-user-1',
    createdAt: now,
    updatedAt: now,
    members: [
      { userId: 'mock-user-1', name: 'Thunder Bolt', slug: 'thunder-bolt', image: '', role: 'administrator', siteRole: 'USER' },
    ],
  },
]

let mockTeamApplications: teammanager.TeamApplicationView[] = [
  {
    id: 'app_team_001',
    name: 'Velocity Red',
    slug: 'velocity-red',
    logo: '',
    status: 'PENDING',
    applicationType: 'NEW_TEAM',
    targetOrganization: null as unknown as teammanager.LinkedOrganization,
    submittedByUserId: 'mock-user-2',
    createdAt: now,
    updatedAt: now,
    primaryOrganization: {
      id: 'org_mock_urs',
      name: 'URS Mock Team',
      slug: 'urs-mock-team',
      logo: '',
      description: '',
      orgType: 'ORGANIZATION',
      status: 'APPROVED',
      isPrimary: true,
      memberCount: 2,
    },
    secondaryOrganizations: [],
    members: [
      { userId: 'mock-user-2', name: 'Shadow Runner', slug: 'shadow-runner', image: '', role: 'member', siteRole: 'USER' },
    ],
  },
]

export async function submitOrganizationApplication(
  params: {
    name: string
    slug?: string
    logo?: string | null
    discordInvite: string
    vrchatGroupId: string
    initialRoster?: string[]
  },
  _authorization: string,
): Promise<teammanager.OrgApplicationView> {
  if (!MOCK_MODE) {
    return appClient.teammanager.SubmitOrganizationApplication({
      name: params.name,
      slug: params.slug ?? null,
      logo: params.logo ?? null,
      discordInvite: params.discordInvite,
      vrchatGroupId: params.vrchatGroupId,
      initialRoster: params.initialRoster ?? [],
    } as unknown as teammanager.SubmitOrgApplicationRequest)
  }

  const id = `app_org_${Math.floor(Math.random() * 10000)}`
  const slug = params.slug || params.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')
  const appView: teammanager.OrgApplicationView = {
    id,
    name: params.name,
    slug,
    logo: params.logo ?? '',
    orgType: 'ORGANIZATION',
    status: 'PENDING',
    discordInvite: params.discordInvite,
    vrchatGroupId: params.vrchatGroupId,
    submittedByUserId: 'mock-admin-1',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    members: (params.initialRoster || []).map((uid) => {
      const u = mockUserProfiles.get(uid)
      return { userId: uid, name: u ? u.name : uid, slug: u?.slug ?? '', image: u?.image ?? '', role: 'administrator', siteRole: u?.siteRole ?? 'USER' }
    }),
  }
  mockOrgApplications.push(appView)
  return appView
}

export async function convertAdminTeamToOrg(
  teamId: string,
  _authorization: string,
): Promise<teammanager.AdminOrganizationDetail> {
  if (!MOCK_MODE) {
    return appClient.teammanager.ConvertTeamToOrg({
      teamId,
    })
  }

  throw new Error('Not implemented in mock mode')
}

export async function submitTeamApplication(
  params: {
    teamId?: string
    name: string
    slug?: string
    logo?: string | null
    primaryOrganizationId: string
    secondaryOrganizationIds?: string[]
    initialRoster?: string[]
  },
  _authorization: string,
): Promise<teammanager.TeamApplicationView> {
  if (!MOCK_MODE) {
    return appClient.teammanager.SubmitTeamApplication({
      teamId: params.teamId ?? null,
      name: params.name,
      slug: params.slug ?? null,
      logo: params.logo ?? null,
      primaryOrganizationId: params.primaryOrganizationId,
      secondaryOrganizationIds: params.secondaryOrganizationIds ?? [],
      initialRoster: params.initialRoster ?? [],
    } as unknown as teammanager.SubmitTeamApplicationRequest)
  }

  const id = `app_team_${Math.floor(Math.random() * 10000)}`
  const slug = params.slug || params.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')
  const appView: teammanager.TeamApplicationView = {
    id,
    name: params.name,
    slug,
    logo: params.logo ?? '',
    status: 'PENDING',
    applicationType: 'NEW_TEAM',
    targetOrganization: null as unknown as teammanager.LinkedOrganization,
    submittedByUserId: 'mock-admin-1',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    primaryOrganization: {
      id: params.primaryOrganizationId,
      name: 'URS Mock Team',
      slug: 'urs-mock-team',
      logo: '',
      description: '',
      orgType: 'ORGANIZATION',
      status: 'APPROVED',
      isPrimary: true,
      memberCount: 2,
    },
    secondaryOrganizations: (params.secondaryOrganizationIds || []).map((secId) => ({
      id: secId,
      name: `Secondary Org (${secId})`,
      slug: secId,
      logo: '',
      description: '',
      orgType: 'ORGANIZATION',
      status: 'APPROVED',
      isPrimary: false,
      memberCount: 0,
    })),
    members: (params.initialRoster || []).map((uid) => {
      const u = mockUserProfiles.get(uid)
      return { userId: uid, name: u ? u.name : uid, slug: u?.slug ?? '', image: u?.image ?? '', role: 'member', siteRole: u?.siteRole ?? 'USER' }
    }),
  }
  mockTeamApplications.push(appView)
  return appView
}

export async function listAdminApplications(
  _authorization: string,
): Promise<teammanager.ListApplicationsResponse> {
  if (!MOCK_MODE) {
    return appClient.teammanager.ListApplications({})
  }

  return {
    organizations: mockOrgApplications.filter((a) => a.status === 'PENDING'),
    teams: mockTeamApplications.filter((a) => a.status === 'PENDING'),
  }
}

export async function reviewAdminApplication(
  id: string,
  type: 'ORGANIZATION' | 'TEAM' | 'TEAM_ORG',
  action: 'APPROVE' | 'REJECT',
  authorization: string,
  organizationId?: string,
): Promise<void> {
  if (!MOCK_MODE) {
    await appClient.teammanager.ReviewApplication({
      id,
      type,
      action,
      organizationId: organizationId ?? '',
    })
    return
  }

  if (type === 'ORGANIZATION') {
    const app = mockOrgApplications.find((a) => a.id === id)
    if (app) {
      app.status = action === 'APPROVE' ? 'APPROVED' : 'REJECTED'
    }
  } else if (type === 'TEAM_ORG') {
    const app = mockTeamApplications.find(
      (a) => a.id === id && a.applicationType === 'ORG_AFFILIATION' && a.targetOrganization?.id === organizationId,
    )
    if (app) {
      app.status = action === 'APPROVE' ? 'APPROVED' : 'REJECTED'
      if (action === 'APPROVE' && organizationId) {
        const team = mockTeamsList.find((t) => t.id === id)
        if (team && app.targetOrganization) {
          const orgs = (team as any).organizations || []
          if (!orgs.some((o: any) => o.id === organizationId)) {
            orgs.push({ ...app.targetOrganization, status: 'APPROVED', isPrimary: false })
          }
          ;(team as any).organizations = orgs
        }
      }
    }
  } else {
    const app = mockTeamApplications.find((a) => a.id === id && a.applicationType !== 'ORG_AFFILIATION')
    if (app) {
      app.status = action === 'APPROVE' ? 'APPROVED' : 'REJECTED'
      if (action === 'APPROVE') {
        mockTeamsList.push({
          id: app.id,
          name: app.name,
          slug: app.slug,
          logo: app.logo,
          status: 'APPROVED',
          primaryOrganizationId: app.primaryOrganization.id,
          organizations: [app.primaryOrganization, ...app.secondaryOrganizations],
          pendingOrganizations: [],
          stats: { rankingAverage: null, pointsAverage: null, seasonRank: null, averagePointsPerEvent: null },
          administratorSlotsRemaining: 3,
          members: app.members as any,
        } as unknown as teammanager.Team)
      }
    }
  }
}

export async function linkSecondaryOrganization(
  teamId: string,
  organizationId: string,
  authorization: string,
): Promise<teammanager.Team> {
  if (!MOCK_MODE) {
    return appClient.teammanager.LinkSecondaryOrganization({
      teamId,
      organizationId,
    })
  }

  const team = mockTeamsList.find((t) => t.id === teamId)
  if (!team) throw new Error('Team not found')
  const orgs = (team as any).organizations || []
  if (!orgs.some((o: any) => o.id === organizationId)) {
    orgs.push({
      id: organizationId,
      name: `Secondary Org (${organizationId})`,
      slug: organizationId,
      logo: null,
      orgType: 'ORGANIZATION',
      status: 'APPROVED',
      isPrimary: false,
    })
  }
  ;(team as any).organizations = orgs
  return team
}

export async function unlinkSecondaryOrganization(
  teamId: string,
  organizationId: string,
  authorization: string,
): Promise<teammanager.Team> {
  if (!MOCK_MODE) {
    return appClient.teammanager.UnlinkSecondaryOrganization({
      teamId,
      organizationId,
    })
  }

  const team = mockTeamsList.find((t) => t.id === teamId)
  if (!team) throw new Error('Team not found')
  let orgs = (team as any).organizations || []
  orgs = orgs.filter((o: any) => o.id !== organizationId || o.isPrimary)
  ;(team as any).organizations = orgs
  return team
}

export async function listApprovedOrganizations(): Promise<teammanager.ListOrganizationsResponse> {
  if (!MOCK_MODE) {
    return appClient.teammanager.ListApprovedOrganizations()
  }

  return {
    organizations: [
      {
        id: 'org_mock_urs',
        name: 'URS Mock Team',
        slug: 'urs-mock-team',
        logo: '',
        description: '',
        orgType: 'ORGANIZATION',
        status: 'APPROVED',
        isPrimary: false,
        memberCount: 2,
      },
    ],
  }
}

export async function updateAdminTeam(
  id: string,
  params: {
    name?: string
    slug?: string
    logo?: string | null
    clearLogo?: boolean
    description?: string | null
    clearDescription?: boolean
  },
  _authorization: string,
): Promise<teammanager.Team> {
  if (!MOCK_MODE) {
    return appClient.teammanager.UpdateTeam({
      id,
      name: params.name,
      slug: params.slug,
      logo: params.logo ?? undefined,
      clearLogo: params.clearLogo,
      description: params.description ?? undefined,
      clearDescription: params.clearDescription,
    } as unknown as teammanager.UpdateTeamRequest)
  }

  const teamIndex = mockTeamsList.findIndex((t) => t.id === id)
  if (teamIndex === -1) throw new Error('Mock team not found')
  const team = mockTeamsList[teamIndex]

  team.name = params.name ?? team.name
  team.slug = params.slug ?? team.slug
  if (params.clearLogo) {
    team.logo = ''
  } else if (params.logo !== undefined) {
    team.logo = params.logo ?? team.logo
  }
  if (params.clearDescription) {
    team.description = ''
  } else if (params.description !== undefined) {
    team.description = params.description ?? ''
  }

  return team
}

export async function listAdminTeamMembers(
  teamId: string,
  search?: string,
  limit?: number,
  offset?: number,
): Promise<{ members: Array<{ userId: string; name: string; slug: string | null; role: string }>; total: number }> {
  if (!MOCK_MODE) {
    return appClient.teammanager.ListTeamMembers(teamId, {
      Search: search ?? '',
      Limit: limit ?? 0,
      Offset: offset ?? 0,
    })
  }

  const team = mockTeamsList.find((t) => t.id === teamId)
  if (!team) {
    throw new Error('Mock team not found')
  }

  let filtered = team.members.map((m) => {
    const user = mockUserProfiles.get(m.userId)
    return {
      userId: m.userId,
      name: m.name,
      slug: user ? user.slug : null,
      role: m.role,
    }
  })

  if (search) {
    const lower = search.toLowerCase()
    filtered = filtered.filter((m) => m.name.toLowerCase().includes(lower) || (m.slug && m.slug.toLowerCase().includes(lower)))
  }

  const total = filtered.length
  if (offset !== undefined) {
    filtered = filtered.slice(offset)
  }
  if (limit !== undefined) {
    filtered = filtered.slice(0, limit)
  }

  return { members: filtered, total }
}

// -----------------------------------------------------------------------------
// RECOMPUTATION OPERATIONS
// -----------------------------------------------------------------------------

export async function recomputeEventPoints(
  eventId: string,
  _authorization: string,
): Promise<{ success: boolean }> {
  if (!MOCK_MODE) {
    return appClient.eventmanager.RecomputeEventPoints({ id: eventId })
  }
  recomputeMockOverview(eventId)
  return { success: true }
}

// -----------------------------------------------------------------------------
// DATASETS OPERATIONS
// -----------------------------------------------------------------------------

export async function listAdminDatasets(eventId: string): Promise<{ datasets: eventmanager.DatasetView[] }> {
  if (!MOCK_MODE) {
    return appClient.eventmanager.ListDatasets({ EventID: eventId })
  }
  return { datasets: [] }
}

export async function createAdminDataset(
  eventId: string,
  source: string,
  rows: number,
  status: string,
  _authHeader: string
): Promise<eventmanager.DatasetView> {
  if (!MOCK_MODE) {
    return appClient.eventmanager.CreateDataset({
      eventId,
      source,
      rows,
      status,
    })
  }
  const id = `dataset_${Math.floor(Math.random() * 10000)}`
  return {
    id,
    eventId,
    source,
    rows,
    status,
    importedAt: '',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  }
}

export async function updateAdminDatasetStatus(
  eventId: string,
  datasetId: string,
  status: string,
  _authHeader: string
): Promise<eventmanager.DatasetView> {
  if (!MOCK_MODE) {
    return appClient.eventmanager.UpdateDatasetStatus({
      eventId,
      datasetId,
      status,
    })
  }
  return {
    id: datasetId,
    eventId,
    source: 'Mock Source',
    rows: 10,
    status,
    importedAt: new Date().toISOString(),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  }
}

export async function createAdminTeam(
  params: { name: string; logo?: string | null; description?: string | null; primaryOrganizationId?: string | null },
  _authorization: string,
): Promise<teammanager.Team> {
  if (!MOCK_MODE) {
    return appClient.teammanager.CreateTeam({
      name: params.name,
      logo: params.logo ?? null,
      description: params.description ?? null,
      primaryOrganizationId: params.primaryOrganizationId ?? null,
    } as unknown as teammanager.CreateTeamRequest)
  }

  const slug = params.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')

  if (mockTeamsList.some((t) => t.slug === slug)) {
    throw new Error('team with this slug already exists')
  }

  const id = `org_mock_${Math.floor(Math.random() * 10000)}`
  const newTeam = {
    id,
    name: params.name,
    slug,
    logo: params.logo ?? '',
    stats: {
      rankingAverage: 0,
      pointsAverage: 0,
      seasonRank: 0,
      averagePointsPerEvent: 0,
      teamEventsParticipated: 0,
      teamTotalPoints: 0,
      teamAveragePoints: 0,
      teamEventRankAverage: 0,
      seasonRankSource: 'MEMBER_AVERAGE',
      year: new Date().getUTCFullYear(),
      availableYears: [new Date().getUTCFullYear()],
    },
    administratorSlotsRemaining: 3,
    members: [],
  } as unknown as teammanager.Team

  mockTeamsList.unshift(newTeam)
  return newTeam
}

export async function addAdminTeamMember(
  teamId: string,
  params: { userId: string; role?: string },
  _authorization: string,
): Promise<teammanager.Team> {
  if (!MOCK_MODE) {
    return appClient.teammanager.AddTeamMember({
      id: teamId,
      userId: params.userId,
      role: params.role ?? 'member',
    })
  }

  const teamIndex = mockTeamsList.findIndex((t) => t.id === teamId)
  if (teamIndex === -1) {
    throw new Error('Mock team not found')
  }

  const user = mockUserProfiles.get(params.userId)
  if (!user) {
    throw new Error('Mock user not found')
  }

  const team = mockTeamsList[teamIndex]
  if (team.members.some((m) => m.userId === params.userId)) {
    throw new Error('user is already a member of this team')
  }

  const role = params.role ?? 'member'
  if (role === 'administrator') {
    const adminsCount = team.members.filter((m) => m.role === 'administrator').length
    if (adminsCount >= 3) {
      throw new Error('At most three administrators can belong to an organization.')
    }
  }

  team.members.push({ userId: user.id, name: user.name, slug: user.slug ?? '', image: user.image ?? '', role, siteRole: user.siteRole ?? 'USER' })
  team.administratorSlotsRemaining = Math.max(3 - team.members.filter((m) => m.role === 'administrator').length, 0)

  user.teams = [...user.teams, { organizationId: team.id, name: team.name, slug: team.slug, logo: team.logo ?? '', role }]
  mockUserProfiles.set(user.id, user)

  return team
}

export async function updateAdminTeamMemberRole(
  teamId: string,
  userId: string,
  role: string,
  _authorization: string,
): Promise<teammanager.Team> {
  if (!MOCK_MODE) {
    return appClient.teammanager.UpdateTeamMemberRole({
      id: teamId,
      userId,
      role,
    })
  }

  const teamIndex = mockTeamsList.findIndex((t) => t.id === teamId)
  if (teamIndex === -1) {
    throw new Error('Mock team not found')
  }
  const team = mockTeamsList[teamIndex]

  const memberIndex = team.members.findIndex((m) => m.userId === userId)
  if (memberIndex === -1) {
    throw new Error('member not found')
  }

  const oldRole = team.members[memberIndex].role
  if (role === 'administrator' && oldRole !== 'administrator') {
    const adminsCount = team.members.filter((m) => m.role === 'administrator').length
    if (adminsCount >= 3) {
      throw new Error('At most three administrators can belong to an organization.')
    }
  }

  team.members[memberIndex].role = role
  team.administratorSlotsRemaining = Math.max(3 - team.members.filter((m) => m.role === 'administrator').length, 0)

  const user = mockUserProfiles.get(userId)
  if (user) {
    user.teams = user.teams.map((t) => (t.organizationId === teamId ? { ...t, role } : t))
    mockUserProfiles.set(userId, user)
  }

  return team
}

export async function removeAdminTeamMember(
  teamId: string,
  userId: string,
  _authorization: string,
): Promise<teammanager.Team> {
  if (!MOCK_MODE) {
    return appClient.teammanager.RemoveTeamMember({
      ID: teamId,
      UserID: userId,
    })
  }

  const teamIndex = mockTeamsList.findIndex((t) => t.id === teamId)
  if (teamIndex === -1) {
    throw new Error('Mock team not found')
  }
  const team = mockTeamsList[teamIndex]

  const memberIndex = team.members.findIndex((m) => m.userId === userId)
  if (memberIndex === -1) {
    throw new Error('member not found')
  }

  team.members.splice(memberIndex, 1)
  team.administratorSlotsRemaining = Math.max(3 - team.members.filter((m) => m.role === 'administrator').length, 0)

  const user = mockUserProfiles.get(userId)
  if (user) {
    user.teams = user.teams.filter((t) => t.organizationId !== teamId)
    mockUserProfiles.set(userId, user)
  }

  return team
}

export async function recalculateRatings(
  _authorization: string,
): Promise<{
  racesProcessed: number
  resultsUpdated: number
  usersRated: number
  yearsProcessed: number[]
  calculatedAt: string
}> {
  if (!MOCK_MODE) {
    return appClient.scorecalc.RecalculateRatings()
  }
  return {
    racesProcessed: 4,
    resultsUpdated: 10,
    usersRated: 3,
    yearsProcessed: [new Date().getUTCFullYear()],
    calculatedAt: new Date().toISOString(),
  }
}

let mockOrgNewsletters: teammanager.Newsletter[] = [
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
    content: '# Season 4 Grand Prix\n\nWelcome racers! Here is everything you need to know for **Season 4**.',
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

export async function listOrgNewsletters(
  organizationId: string,
  limit = 50,
  offset = 0,
): Promise<teammanager.ListNewslettersResponse> {
  if (!MOCK_MODE) {
    return appClient.teammanager.ListNewsletters({
      Scope: 'org',
      OrganizationID: organizationId,
      Search: '',
      Status: '',
      OwnerType: '',
      OwnerID: '',
      Limit: limit,
      Offset: offset,
    })
  }
  const items = mockOrgNewsletters.filter((n) => n.organizationId === organizationId || n.teamId === organizationId)
  return {
    newsletters: items.slice(offset, offset + limit),
    total: items.length,
  }
}

export async function listAdminNewsletters(
  params: Partial<teammanager.ListNewslettersRequest> = {},
): Promise<teammanager.ListNewslettersResponse> {
  const req: teammanager.ListNewslettersRequest = {
    Scope: 'admin',
    OrganizationID: params.OrganizationID ?? '',
    Search: params.Search ?? '',
    Status: params.Status ?? '',
    OwnerType: params.OwnerType ?? '',
    OwnerID: params.OwnerID ?? '',
    Limit: params.Limit ?? 20,
    Offset: params.Offset ?? 0,
  }
  if (!MOCK_MODE) {
    return appClient.teammanager.ListNewsletters(req)
  }
  let items = [...mockOrgNewsletters]
  if (req.Status) {
    items = items.filter((n) => n.status === req.Status)
  }
  if (req.OwnerType) {
    items = items.filter((n) => n.ownerType === req.OwnerType)
  }
  if (req.OwnerID) {
    items = items.filter((n) => n.organizationId === req.OwnerID || n.teamId === req.OwnerID)
  }
  if (req.Search.trim()) {
    const q = req.Search.trim().toLowerCase()
    items = items.filter(
      (n) =>
        n.title.toLowerCase().includes(q) ||
        (n.summary ?? '').toLowerCase().includes(q) ||
        n.organizationName.toLowerCase().includes(q) ||
        n.authorName.toLowerCase().includes(q),
    )
  }
  return {
    newsletters: items.slice(req.Offset, req.Offset + req.Limit),
    total: items.length,
  }
}

export async function getAdminNewsletter(id: string): Promise<teammanager.Newsletter> {
  if (!MOCK_MODE) {
    return appClient.teammanager.GetNewsletter(id)
  }
  const found = mockOrgNewsletters.find((n) => n.id === id)
  if (!found) {
    throw new Error('Newsletter not found')
  }
  return found
}

export async function createNewsletter(
  params: teammanager.CreateNewsletterRequest,
): Promise<teammanager.Newsletter> {
  if (!MOCK_MODE) {
    return appClient.teammanager.CreateNewsletter(params)
  }
  const timestamp = new Date().toISOString()
  const item: teammanager.Newsletter = {
    id: `nl_mock_${Date.now()}`,
    organizationId: params.organizationId,
    organizationName: 'Organization',
    organizationSlug: params.organizationId,
    organizationLogo: '',
    ownerType: 'ORGANIZATION',
    teamId: '',
    authorId: 'mock-admin-1',
    authorName: 'Mock Admin',
    authorSlug: 'mock-admin',
    authorImage: '',
    authorSiteRole: 'SITE_ADMIN',
    title: params.title,
    slug: params.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'newsletter',
    summary: params.summary ?? '',
    thumbnailUrl: params.thumbnailUrl ?? '',
    content: params.content,
    status: params.status || 'DRAFT',
    publishedAt: params.status === 'PUBLISHED' ? timestamp : '',
    editedAt: '',
    editedByUserId: '',
    editedByName: '',
    editedBySlug: '',
    editedBySiteRole: '',
    createdAt: timestamp,
    updatedAt: timestamp,
  }
  mockOrgNewsletters = [item, ...mockOrgNewsletters]
  return item
}

export async function updateNewsletter(
  params: teammanager.UpdateNewsletterRequest,
): Promise<teammanager.Newsletter> {
  if (!MOCK_MODE) {
    return appClient.teammanager.UpdateNewsletter(params)
  }
  const idx = mockOrgNewsletters.findIndex((n) => n.id === params.id)
  if (idx === -1) {
    throw new Error('Newsletter not found')
  }
  const existing = mockOrgNewsletters[idx]
  const nextStatus = params.status ?? existing.status
  const nextTitle = params.title ?? existing.title
  const nextSummary = params.clearSummary ? '' : (params.summary !== undefined ? params.summary : existing.summary)
  const nextThumb = params.clearThumbnail ? '' : (params.thumbnailUrl !== undefined ? params.thumbnailUrl : existing.thumbnailUrl)
  const nextContent = params.content ?? existing.content
  const contentChanged =
    nextTitle !== existing.title ||
    nextSummary !== existing.summary ||
    nextThumb !== existing.thumbnailUrl ||
    nextContent !== existing.content
  const timestamp = new Date().toISOString()
  const updated: teammanager.Newsletter = {
    ...existing,
    title: nextTitle,
    summary: nextSummary,
    thumbnailUrl: nextThumb,
    content: nextContent,
    status: nextStatus,
    publishedAt: nextStatus === 'PUBLISHED' ? (existing.publishedAt || timestamp) : '',
    editedAt: contentChanged ? timestamp : existing.editedAt,
    editedByUserId: contentChanged ? 'mock-admin-1' : existing.editedByUserId,
    editedByName: contentChanged ? 'Mock Admin' : existing.editedByName,
    updatedAt: timestamp,
  }
  mockOrgNewsletters[idx] = updated
  return updated
}

export async function deleteNewsletter(id: string): Promise<void> {
  if (!MOCK_MODE) {
    return appClient.teammanager.DeleteNewsletter(id)
  }
  mockOrgNewsletters = mockOrgNewsletters.filter((n) => n.id !== id)
}

export async function deleteAdminUser(
  userId: string,
  authorization: string,
): Promise<{ deleted: boolean }> {
  if (!MOCK_MODE) {
    return appClient.auth.DeleteUser(userId)
  }
  if (!mockUserProfiles.has(userId)) {
    throw new Error('Mock user not found')
  }
  mockUserProfiles.delete(userId)
  return { deleted: true }
}

export async function deleteAdminOrganization(
  orgId: string,
  authorization: string,
): Promise<{ deleted: boolean }> {
  if (!MOCK_MODE) {
    return appClient.teammanager.DeleteAdminOrganization(orgId)
  }
  const idx = mockTeamsList.findIndex((t) => t.id === orgId || t.slug === orgId)
  if (idx !== -1) {
    mockTeamsList.splice(idx, 1)
  }
  return { deleted: true }
}

export async function deleteAdminTeam(
  teamId: string,
  authorization: string,
): Promise<{ deleted: boolean }> {
  if (!MOCK_MODE) {
    return appClient.teammanager.DeleteAdminTeam(teamId)
  }
  const idx = mockTeamsList.findIndex((t) => t.id === teamId || t.slug === teamId)
  if (idx === -1) {
    throw new Error('Mock team not found')
  }
  mockTeamsList.splice(idx, 1)
  return { deleted: true }
}


