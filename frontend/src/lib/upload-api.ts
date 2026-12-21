import { API_BASE_URL, getStoredSessionToken } from './api'

export type ImageUploadProviderName =
  | 'disabled'
  | 'encore_objects'
  | 's3_compatible'
  | 'pomf'
  | 'imgur'

export interface ImageUploadConfig {
  provider: ImageUploadProviderName
  providerChain: ImageUploadProviderName[]
  maxBytes: number
  allowedMimeTypes: string[]
  s3PublicBaseUrl: string
  s3Endpoint: string
  s3Bucket: string
  s3Region: string
  pomfUploadUrl: string
  pomfPublicBaseUrl: string
  pomfFieldName: string
}

export interface AdminImageUploadSettingsResponse {
  config: ImageUploadConfig
  hasImgurClientId: boolean
  hasS3Credentials: boolean
  hasPomfToken: boolean
  s3AccessKeyIdPreview?: string
  s3SecretAccessKeyPreview?: string
  pomfApiTokenPreview?: string
  imgurClientIdPreview?: string
}

export interface PublicUploadConfigResponse {
  enabled: boolean
  provider: string
  providers?: string[]
  maxBytes: number
  allowedMimeTypes: string[]
}

export interface UploadImageResponse {
  url: string
  contentType: string
  provider: string
}

function authHeaders(extra?: Record<string, string>): HeadersInit {
  const token = getStoredSessionToken()
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...extra,
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`
  }
  return headers
}

async function parseErrorMessage(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as { message?: string }
    if (body?.message) return body.message
  } catch {
    // ignore JSON parse failure
  }
  return `Request failed with status ${res.status}`
}

export async function getPublicUploadConfig(): Promise<PublicUploadConfigResponse> {
  const res = await fetch(`${API_BASE_URL}/api/config/upload`)
  if (!res.ok) {
    return { enabled: false, provider: 'disabled', maxBytes: 0, allowedMimeTypes: [] }
  }
  return res.json() as Promise<PublicUploadConfigResponse>
}

export async function getAdminImageUploadSettings(): Promise<AdminImageUploadSettingsResponse> {
  const res = await fetch(`${API_BASE_URL}/api/admin/settings/image-upload`, {
    headers: authHeaders(),
  })
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res))
  }
  return res.json() as Promise<AdminImageUploadSettingsResponse>
}

export interface UpdateImageUploadSettingsPayload extends ImageUploadConfig {
  s3AccessKeyId?: string
  s3SecretAccessKey?: string
  clearS3Credentials?: boolean
  pomfApiToken?: string
  clearPomfToken?: boolean
  imgurClientId?: string
  clearImgurClientId?: boolean
}

export async function updateAdminImageUploadSettings(
  config: UpdateImageUploadSettingsPayload,
): Promise<AdminImageUploadSettingsResponse> {
  const res = await fetch(`${API_BASE_URL}/api/admin/settings/image-upload`, {
    method: 'PUT',
    headers: authHeaders(),
    body: JSON.stringify(config),
  })
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res))
  }
  return res.json() as Promise<AdminImageUploadSettingsResponse>
}

export async function uploadImage(params: {
  purpose: 'avatar' | 'logo' | 'banner'
  contentType: string
  dataBase64: string
}): Promise<UploadImageResponse> {
  const res = await fetch(`${API_BASE_URL}/api/uploads/image`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(params),
  })
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res))
  }
  const result = (await res.json()) as UploadImageResponse
  // Ensure relative self-hosted upload URLs resolve cleanly against API_BASE_URL.
  if (result.url.startsWith('/api/')) {
    return { ...result, url: `${API_BASE_URL}${result.url}` }
  }
  return result
}
