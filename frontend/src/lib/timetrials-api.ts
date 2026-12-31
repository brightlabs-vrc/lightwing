import { appClient } from './api'
import type { timetrials } from './client'

export type RacecourseView = timetrials.RacecourseView
export type SubmissionView = timetrials.SubmissionView
export type CourseLeaderboardEntry = timetrials.CourseLeaderboardEntry
export type GetCourseLeaderboardResponse = timetrials.GetCourseLeaderboardResponse
export type RecentVerifiedEntry = timetrials.RecentVerifiedEntry
export type ListAdminQueueResponse = timetrials.ListAdminQueueResponse

// ─── Public & Authenticated User APIs ────────────────────────────────────────

export async function listRacecourses(params?: {
  includeInactive?: boolean
  trackType?: string
}): Promise<timetrials.ListRacecoursesResponse> {
  return appClient.timetrials.ListRacecourses({
    IncludeInactive: params?.includeInactive ?? false,
    TrackType: params?.trackType ?? '',
  })
}

export async function getRacecourseDetail(params: {
  slug?: string
  id?: string
}): Promise<timetrials.RacecourseView> {
  return appClient.timetrials.GetRacecourseDetail({
    Slug: params.slug ?? '',
    ID: params.id ?? '',
  })
}

export async function getTimeTrialLeaderboard(params: {
  courseSlug?: string
  courseId?: string
  page?: number
  pageSize?: number
}): Promise<timetrials.GetCourseLeaderboardResponse> {
  return appClient.timetrials.GetCourseLeaderboard({
    CourseSlug: params.courseSlug ?? '',
    CourseID: params.courseId ?? '',
    Page: params.page ?? 1,
    PageSize: params.pageSize ?? 25,
  })
}

export async function listRecentVerifiedTimeTrials(
  limit = 5,
): Promise<timetrials.ListRecentVerifiedResponse> {
  return appClient.timetrials.ListRecentVerified({ Limit: limit })
}

export async function submitTimeTrial(payload: {
  racecourseId: string
  timeMs?: number
  timeFormatted?: string
  evidenceUrl?: string
  evidenceImageUrl?: string
  notes?: string
}): Promise<timetrials.SubmissionView> {
  return appClient.timetrials.SubmitTimeTrial(
    payload as unknown as timetrials.SubmitTimeTrialRequest,
  )
}

export async function listMyTimeTrialSubmissions(): Promise<timetrials.ListMySubmissionsResponse> {
  return appClient.timetrials.ListMySubmissions()
}

export async function withdrawTimeTrialSubmission(id: string): Promise<void> {
  return appClient.timetrials.WithdrawSubmission({ id })
}

// ─── Admin / Staff APIs (EVENT_ADMIN & SITE_ADMIN) ───────────────────────────

export async function createRacecourse(payload: {
  name: string
  slug?: string
  location?: string
  distanceMeters: number
  trackType: string
  vrchatWorldUrl?: string
  thumbnailUrl?: string
  description?: string
}): Promise<timetrials.RacecourseView> {
  return appClient.timetrials.CreateRacecourse(
    payload as unknown as timetrials.CreateRacecourseRequest,
  )
}

export async function updateRacecourse(payload: {
  id: string
  name?: string
  slug?: string
  location?: string
  distanceMeters?: number
  trackType?: string
  vrchatWorldUrl?: string
  thumbnailUrl?: string
  description?: string
  isActive?: boolean
}): Promise<timetrials.RacecourseView> {
  return appClient.timetrials.UpdateRacecourse(
    payload as unknown as timetrials.UpdateRacecourseRequest,
  )
}

export async function deleteRacecourse(id: string): Promise<void> {
  return appClient.timetrials.DeleteRacecourse({ id })
}

export async function listAdminTimeTrialQueue(params?: {
  status?: 'PENDING' | 'APPROVED' | 'REJECTED' | 'ALL'
  racecourseId?: string
  search?: string
  limit?: number
  offset?: number
}): Promise<timetrials.ListAdminQueueResponse> {
  return appClient.timetrials.ListAdminQueue({
    Status: params?.status ?? 'PENDING',
    RacecourseID: params?.racecourseId ?? '',
    Search: params?.search ?? '',
    Limit: params?.limit ?? 50,
    Offset: params?.offset ?? 0,
  })
}

export async function reviewAdminTimeTrial(
  payload: timetrials.ReviewTimeTrialRequest,
): Promise<timetrials.SubmissionView> {
  return appClient.timetrials.ReviewTimeTrial(payload)
}
