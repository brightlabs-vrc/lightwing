import { createFileRoute } from '@tanstack/react-router'
import { useEffect, useMemo, useState } from 'react'
import { Button, Flash, FormControl, IconButton, Label, Select, TextInput } from '@primer/react'
import { ArrowDownIcon, ArrowUpIcon, PlusIcon, TrashIcon } from '@primer/octicons-react'
import { useAuth } from '../../hooks/useAuth'
import { requireSiteAdmin } from '../../lib/auth-guard'
import { AdminLayout } from './-AdminLayout'
import { PrimerSkeletonDetail } from '../../components/LoadingSkeleton'
import {
  getAdminImageUploadSettings,
  updateAdminImageUploadSettings,
  type AdminImageUploadSettingsResponse,
  type ImageUploadConfig,
  type ImageUploadProviderName,
} from '../../lib/upload-api'

export const Route = createFileRoute('/admin/settings')({
  beforeLoad: async ({ location }) => {
    await requireSiteAdmin(location)
  },
  component: AdminSettingsPage,
})

const ALL_PROVIDERS: Array<{ value: Exclude<ImageUploadProviderName, 'disabled'>; label: string }> = [
  { value: 'encore_objects', label: 'Encore Object Storage (Recommended)' },
  { value: 's3_compatible', label: 'S3-Compatible (Cloudflare R2 / B2 / S3)' },
  { value: 'pomf', label: 'Pomf API' },
  { value: 'imgur', label: 'Imgur API (Optional)' },
]

function providerLabel(value: ImageUploadProviderName): string {
  return ALL_PROVIDERS.find((p) => p.value === value)?.label ?? value
}

const BYTES_PER_MB = 1024 * 1024

const DEFAULT_CONFIG: ImageUploadConfig = {
  provider: 'disabled',
  providerChain: [],
  maxBytes: 2 * BYTES_PER_MB,
  allowedMimeTypes: ['image/webp', 'image/png', 'image/jpeg'],
  s3PublicBaseUrl: '',
  s3Endpoint: '',
  s3Bucket: '',
  s3Region: 'auto',
  pomfUploadUrl: '',
  pomfPublicBaseUrl: '',
  pomfFieldName: 'files[]',
}

function normalizeLoadedConfig(raw: Partial<ImageUploadConfig>): ImageUploadConfig {
  const merged = { ...DEFAULT_CONFIG, ...raw }
  if (Array.isArray(raw.providerChain) && raw.providerChain.length > 0) {
    merged.providerChain = raw.providerChain.filter((p) => p !== 'disabled')
  } else if (raw.provider && raw.provider !== 'disabled') {
    merged.providerChain = [raw.provider]
  } else {
    merged.providerChain = []
  }
  merged.provider = merged.providerChain[0] ?? 'disabled'
  return merged
}

function bytesToMbInput(bytes: number): string {
  const mb = bytes / BYTES_PER_MB
  return String(Math.round(mb * 100) / 100)
}

function AdminSettingsPage() {
  const { session } = useAuth()
  const isSiteAdmin = session?.user.siteRole === 'SITE_ADMIN'

  const [config, setConfig] = useState<ImageUploadConfig>(DEFAULT_CONFIG)
  const [savedConfig, setSavedConfig] = useState<ImageUploadConfig>(DEFAULT_CONFIG)
  const [maxSizeMbInput, setMaxSizeMbInput] = useState<string>(bytesToMbInput(DEFAULT_CONFIG.maxBytes))
  const [s3AccessKeyId, setS3AccessKeyId] = useState('')
  const [s3SecretAccessKey, setS3SecretAccessKey] = useState('')
  const [clearS3Credentials, setClearS3Credentials] = useState(false)
  const [pomfApiToken, setPomfApiToken] = useState('')
  const [clearPomfToken, setClearPomfToken] = useState(false)
  const [imgurClientId, setImgurClientId] = useState('')
  const [clearImgurClientId, setClearImgurClientId] = useState(false)
  const [providerToAdd, setProviderToAdd] = useState<Exclude<ImageUploadProviderName, 'disabled'>>('encore_objects')
  const [secretsStatus, setSecretsStatus] = useState<
    Pick<
      AdminImageUploadSettingsResponse,
      | 'hasImgurClientId'
      | 'hasS3Credentials'
      | 'hasPomfToken'
      | 's3AccessKeyIdPreview'
      | 's3SecretAccessKeyPreview'
      | 'pomfApiTokenPreview'
      | 'imgurClientIdPreview'
    >
  >({
    hasImgurClientId: false,
    hasS3Credentials: false,
    hasPomfToken: false,
  })
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  useEffect(() => {
    if (!isSiteAdmin) {
      setLoading(false)
      return
    }
    let cancelled = false
    setLoading(true)
    getAdminImageUploadSettings()
      .then((resp) => {
        if (cancelled) return
        const normalized = normalizeLoadedConfig(resp.config)
        setConfig(normalized)
        setSavedConfig(normalized)
        setMaxSizeMbInput(bytesToMbInput(normalized.maxBytes))
        setSecretsStatus({
          hasImgurClientId: resp.hasImgurClientId,
          hasS3Credentials: resp.hasS3Credentials,
          hasPomfToken: resp.hasPomfToken,
          s3AccessKeyIdPreview: resp.s3AccessKeyIdPreview,
          s3SecretAccessKeyPreview: resp.s3SecretAccessKeyPreview,
          pomfApiTokenPreview: resp.pomfApiTokenPreview,
          imgurClientIdPreview: resp.imgurClientIdPreview,
        })
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load settings')
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [isSiteAdmin])

  const hasUnsavedChanges = useMemo(() => {
    if (loading) return false
    const configChanged = JSON.stringify(config) !== JSON.stringify(savedConfig)
    const secretsChanged =
      Boolean(s3AccessKeyId.trim()) ||
      Boolean(s3SecretAccessKey.trim()) ||
      clearS3Credentials ||
      Boolean(pomfApiToken.trim()) ||
      clearPomfToken ||
      Boolean(imgurClientId.trim()) ||
      clearImgurClientId
    return configChanged || secretsChanged
  }, [
    loading,
    config,
    savedConfig,
    s3AccessKeyId,
    s3SecretAccessKey,
    clearS3Credentials,
    pomfApiToken,
    clearPomfToken,
    imgurClientId,
    clearImgurClientId,
  ])

  if (!isSiteAdmin) {
    return (
      <AdminLayout
        title="Site Settings"
        subtitle="Configure an ordered fallback chain of image upload providers for lossless WebP avatars, logos, and event banners."
        breadcrumbs={[{ label: 'Admin', to: '/admin' }, { label: 'Site Settings' }]}
      >
        <Flash variant="danger">Site Administrator access is required to manage global settings.</Flash>
      </AdminLayout>
    )
  }

  const chain = config.providerChain
  const availableToAdd = ALL_PROVIDERS.filter((p) => !chain.includes(p.value))
  const hasProvider = (p: ImageUploadProviderName) => chain.includes(p)

  const addProvider = () => {
    const next = availableToAdd.some((p) => p.value === providerToAdd)
      ? providerToAdd
      : availableToAdd[0]?.value
    if (!next || chain.includes(next)) return
    setConfig((prev) => {
      const updatedChain = [...prev.providerChain, next]
      return { ...prev, providerChain: updatedChain, provider: updatedChain[0] ?? 'disabled' }
    })
  }

  const moveProvider = (index: number, delta: -1 | 1) => {
    const target = index + delta
    if (target < 0 || target >= chain.length) return
    setConfig((prev) => {
      const updatedChain = [...prev.providerChain]
      const [item] = updatedChain.splice(index, 1)
      updatedChain.splice(target, 0, item)
      return { ...prev, providerChain: updatedChain, provider: updatedChain[0] ?? 'disabled' }
    })
  }

  const removeProvider = (index: number) => {
    setConfig((prev) => {
      const updatedChain = prev.providerChain.filter((_, i) => i !== index)
      return { ...prev, providerChain: updatedChain, provider: updatedChain[0] ?? 'disabled' }
    })
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setError(null)
    setSuccess(null)
    try {
      const resp = await updateAdminImageUploadSettings({
        ...config,
        provider: config.providerChain[0] ?? 'disabled',
        ...(s3AccessKeyId.trim() ? { s3AccessKeyId: s3AccessKeyId.trim() } : {}),
        ...(s3SecretAccessKey.trim() ? { s3SecretAccessKey: s3SecretAccessKey.trim() } : {}),
        ...(clearS3Credentials ? { clearS3Credentials: true } : {}),
        ...(pomfApiToken.trim() ? { pomfApiToken: pomfApiToken.trim() } : {}),
        ...(clearPomfToken ? { clearPomfToken: true } : {}),
        ...(imgurClientId.trim() ? { imgurClientId: imgurClientId.trim() } : {}),
        ...(clearImgurClientId ? { clearImgurClientId: true } : {}),
      })
      const normalized = normalizeLoadedConfig(resp.config)
      setConfig(normalized)
      setSavedConfig(normalized)
      setMaxSizeMbInput(bytesToMbInput(normalized.maxBytes))
      setS3AccessKeyId('')
      setS3SecretAccessKey('')
      setClearS3Credentials(false)
      setPomfApiToken('')
      setClearPomfToken(false)
      setImgurClientId('')
      setClearImgurClientId(false)
      setSecretsStatus({
        hasImgurClientId: resp.hasImgurClientId,
        hasS3Credentials: resp.hasS3Credentials,
        hasPomfToken: resp.hasPomfToken,
        s3AccessKeyIdPreview: resp.s3AccessKeyIdPreview,
        s3SecretAccessKeyPreview: resp.s3SecretAccessKeyPreview,
        pomfApiTokenPreview: resp.pomfApiTokenPreview,
        imgurClientIdPreview: resp.imgurClientIdPreview,
      })
      setSuccess('Image upload fallback chain saved.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings')
    } finally {
      setSaving(false)
    }
  }

  return (
    <AdminLayout
      title="Site Settings"
      subtitle="Configure an ordered fallback chain of image upload providers for lossless WebP avatars, logos, and event banners."
      breadcrumbs={[{ label: 'Admin', to: '/admin' }, { label: 'Site Settings' }]}
      actions={
        hasUnsavedChanges ? (
          <Label variant="attention">Unsaved changes</Label>
        ) : undefined
      }
    >
      <div style={{ maxWidth: '820px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '20px' }}>
        {error && <Flash variant="danger">{error}</Flash>}
        {success && <Flash variant="success">{success}</Flash>}

        {loading ? (
          <PrimerSkeletonDetail />
        ) : (
          <form
            onSubmit={(e) => void handleSave(e)}
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '16px',
              padding: '20px',
              border: '1px solid var(--borderColor-default, #d0d7de)',
              borderRadius: '6px',
              backgroundColor: 'var(--bgColor-default, #ffffff)',
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div style={{ fontSize: '14px', fontWeight: 600 }}>Upload Provider Fallback Chain</div>
              <p style={{ margin: 0, fontSize: '13px', color: 'var(--fgColor-muted, #636c76)' }}>
                Uploads try providers from top to bottom. If a provider fails, times out, or hits a rate limit, Lightwing automatically falls back to the next provider. Leave empty to disable direct uploads (URL paste only).
              </p>

              {chain.length === 0 ? (
                <Flash>Direct image uploads are currently disabled. Add a provider below to enable uploads.</Flash>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {chain.map((provider, index) => (
                    <div
                      key={provider}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '8px',
                        padding: '10px 12px',
                        border: '1px solid var(--borderColor-default, #d0d7de)',
                        borderRadius: '6px',
                        backgroundColor: 'var(--bgColor-muted, #f6f8fa)',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                        <Label variant={index === 0 ? 'accent' : 'secondary'}>
                          {index === 0 ? 'Primary' : `Fallback #${index}`}
                        </Label>
                        <span style={{ fontSize: '14px', fontWeight: 500 }}>{providerLabel(provider)}</span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                        <IconButton
                          type="button"
                          icon={ArrowUpIcon}
                          aria-label={`Move ${provider} up`}
                          size="small"
                          disabled={index === 0}
                          onClick={() => moveProvider(index, -1)}
                        />
                        <IconButton
                          type="button"
                          icon={ArrowDownIcon}
                          aria-label={`Move ${provider} down`}
                          size="small"
                          disabled={index === chain.length - 1}
                          onClick={() => moveProvider(index, 1)}
                        />
                        <IconButton
                          type="button"
                          icon={TrashIcon}
                          aria-label={`Remove ${provider}`}
                          size="small"
                          variant="danger"
                          onClick={() => removeProvider(index)}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {availableToAdd.length > 0 && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <Select
                    value={
                      availableToAdd.some((p) => p.value === providerToAdd)
                        ? providerToAdd
                        : availableToAdd[0].value
                    }
                    onChange={(e) => setProviderToAdd(e.target.value as Exclude<ImageUploadProviderName, 'disabled'>)}
                  >
                    {availableToAdd.map((p) => (
                      <Select.Option key={p.value} value={p.value}>
                        {p.label}
                      </Select.Option>
                    ))}
                  </Select>
                  <Button type="button" leadingVisual={PlusIcon} onClick={addProvider}>
                    Add Provider
                  </Button>
                </div>
              )}
            </div>

            <FormControl>
              <FormControl.Label>Maximum File Size (MB)</FormControl.Label>
              <TextInput
                block
                type="number"
                min={0.1}
                max={10}
                step={0.5}
                value={maxSizeMbInput}
                onChange={(e) => {
                  const val = e.target.value
                  setMaxSizeMbInput(val)
                  const parsed = Number(val)
                  if (Number.isFinite(parsed) && parsed > 0) {
                    const clampedBytes = Math.min(
                      10 * BYTES_PER_MB,
                      Math.max(65536, Math.round(parsed * BYTES_PER_MB)),
                    )
                    setConfig((prev) => ({
                      ...prev,
                      maxBytes: clampedBytes,
                    }))
                  }
                }}
              />
              <FormControl.Caption>
                Default is 2 MB ({config.maxBytes.toLocaleString()} bytes). Upper cap is 10 MB.
              </FormControl.Caption>
            </FormControl>

            {hasProvider('encore_objects') && (
              <Flash variant="success">
                <strong>Encore Object Storage:</strong> Uploads are stored directly in the built-in <code>public-uploads</code> bucket and served from <code>/api/uploads/:key</code>. No extra secrets required.
              </Flash>
            )}

            {hasProvider('pomf') && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', paddingTop: '8px', borderTop: '1px solid var(--borderColor-muted, #d8dee4)' }}>
                <div style={{ fontSize: '14px', fontWeight: 600 }}>Pomf API Configuration</div>
                <FormControl required>
                  <FormControl.Label>Pomf Upload Endpoint URL</FormControl.Label>
                  <TextInput
                    block
                    value={config.pomfUploadUrl}
                    onChange={(e) => setConfig((prev) => ({ ...prev, pomfUploadUrl: e.target.value }))}
                    placeholder="https://pomf.example.org/upload.php"
                  />
                </FormControl>
                <FormControl>
                  <FormControl.Label>Public Base URL (optional)</FormControl.Label>
                  <TextInput
                    block
                    value={config.pomfPublicBaseUrl}
                    onChange={(e) => setConfig((prev) => ({ ...prev, pomfPublicBaseUrl: e.target.value }))}
                    placeholder="https://a.pomf.example.org"
                  />
                  <FormControl.Caption>
                    Prepended if your Pomf host returns relative filenames instead of full HTTPS URLs.
                  </FormControl.Caption>
                </FormControl>
                <FormControl>
                  <FormControl.Label>Multipart Field Name</FormControl.Label>
                  <TextInput
                    block
                    value={config.pomfFieldName}
                    onChange={(e) => setConfig((prev) => ({ ...prev, pomfFieldName: e.target.value }))}
                    placeholder="files[]"
                  />
                </FormControl>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', fontSize: '13px' }}>
                  <span>Optional Pomf API Token:</span>
                  <Label variant={secretsStatus.hasPomfToken ? 'success' : 'secondary'}>
                    {secretsStatus.hasPomfToken ? 'Configured' : 'Not set (anonymous)'}
                  </Label>
                  {secretsStatus.hasPomfToken && (
                    <Button
                      type="button"
                      size="small"
                      variant={clearPomfToken ? 'danger' : 'default'}
                      onClick={() => {
                        setClearPomfToken((prev) => !prev)
                        setPomfApiToken('')
                      }}
                    >
                      {clearPomfToken ? 'Will clear on save (Undo)' : 'Clear saved token'}
                    </Button>
                  )}
                </div>
                <FormControl>
                  <FormControl.Label>Pomf API Token (optional)</FormControl.Label>
                  <TextInput
                    block
                    type="password"
                    autoComplete="off"
                    disabled={clearPomfToken}
                    value={pomfApiToken}
                    onChange={(e) => setPomfApiToken(e.target.value)}
                    placeholder={
                      secretsStatus.hasPomfToken
                        ? `Saved (${secretsStatus.pomfApiTokenPreview || '••••'}) — leave blank to keep`
                        : 'Paste API token if required'
                    }
                  />
                  <FormControl.Caption>
                    Write-only and never returned by the API. Env var <code>POMF_API_TOKEN</code> remains supported as fallback.
                  </FormControl.Caption>
                </FormControl>
              </div>
            )}

            {hasProvider('s3_compatible') && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', paddingTop: '8px', borderTop: '1px solid var(--borderColor-muted, #d8dee4)' }}>
                <div style={{ fontSize: '14px', fontWeight: 600 }}>S3-Compatible Configuration</div>
                <FormControl required>
                  <FormControl.Label>S3 Endpoint URL</FormControl.Label>
                  <TextInput
                    block
                    value={config.s3Endpoint}
                    onChange={(e) => setConfig((prev) => ({ ...prev, s3Endpoint: e.target.value }))}
                    placeholder="https://<account>.r2.cloudflarestorage.com"
                  />
                </FormControl>
                <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '12px' }}>
                  <FormControl required>
                    <FormControl.Label>Bucket Name</FormControl.Label>
                    <TextInput
                      block
                      value={config.s3Bucket}
                      onChange={(e) => setConfig((prev) => ({ ...prev, s3Bucket: e.target.value }))}
                      placeholder="lightwing-uploads"
                    />
                  </FormControl>
                  <FormControl>
                    <FormControl.Label>Region</FormControl.Label>
                    <TextInput
                      block
                      value={config.s3Region}
                      onChange={(e) => setConfig((prev) => ({ ...prev, s3Region: e.target.value }))}
                      placeholder="auto"
                    />
                  </FormControl>
                </div>
                <FormControl required>
                  <FormControl.Label>Public Base URL</FormControl.Label>
                  <TextInput
                    block
                    value={config.s3PublicBaseUrl}
                    onChange={(e) => setConfig((prev) => ({ ...prev, s3PublicBaseUrl: e.target.value }))}
                    placeholder="https://cdn.example.com"
                  />
                </FormControl>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', fontSize: '13px' }}>
                  <span>S3 Credentials Status:</span>
                  <Label variant={secretsStatus.hasS3Credentials ? 'success' : 'danger'}>
                    {secretsStatus.hasS3Credentials ? 'Configured' : 'Missing'}
                  </Label>
                  {secretsStatus.hasS3Credentials && (
                    <Button
                      type="button"
                      size="small"
                      variant={clearS3Credentials ? 'danger' : 'default'}
                      onClick={() => {
                        setClearS3Credentials((prev) => !prev)
                        setS3AccessKeyId('')
                        setS3SecretAccessKey('')
                      }}
                    >
                      {clearS3Credentials ? 'Will clear on save (Undo)' : 'Clear saved keys'}
                    </Button>
                  )}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <FormControl>
                    <FormControl.Label>Access Key ID</FormControl.Label>
                    <TextInput
                      block
                      type="password"
                      autoComplete="off"
                      disabled={clearS3Credentials}
                      value={s3AccessKeyId}
                      onChange={(e) => setS3AccessKeyId(e.target.value)}
                      placeholder={
                        secretsStatus.s3AccessKeyIdPreview
                          ? `Saved (${secretsStatus.s3AccessKeyIdPreview}) — leave blank to keep`
                          : 'Paste access key ID'
                      }
                    />
                  </FormControl>
                  <FormControl>
                    <FormControl.Label>Secret Access Key</FormControl.Label>
                    <TextInput
                      block
                      type="password"
                      autoComplete="off"
                      disabled={clearS3Credentials}
                      value={s3SecretAccessKey}
                      onChange={(e) => setS3SecretAccessKey(e.target.value)}
                      placeholder={
                        secretsStatus.s3SecretAccessKeyPreview
                          ? `Saved (${secretsStatus.s3SecretAccessKeyPreview}) — leave blank to keep`
                          : 'Paste secret access key'
                      }
                    />
                  </FormControl>
                </div>
                <span style={{ fontSize: '12px', color: 'var(--fgColor-muted, #636c76)' }}>
                  Saved keys are write-only and never returned by the API. Environment variables <code>UPLOAD_S3_ACCESS_KEY_ID</code> / <code>UPLOAD_S3_SECRET_ACCESS_KEY</code> remain supported as fallback.
                </span>
              </div>
            )}

            {hasProvider('imgur') && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', paddingTop: '8px', borderTop: '1px solid var(--borderColor-muted, #d8dee4)' }}>
                <div style={{ fontSize: '14px', fontWeight: 600 }}>Imgur API Configuration</div>
                <Flash variant="warning">
                  <strong>Heads up:</strong> Imgur&apos;s Terms of Service prohibit using Imgur strictly as a website CDN. Anonymous uploads are rate-limited (~1,250/day), Imgur may block hotlinking on certain referrers, and it is blocked by some ISPs/regions. Prefer Encore Object Storage, R2/S3, or your own Pomf host when possible.
                </Flash>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', fontSize: '13px' }}>
                  <span>Imgur Client ID Status:</span>
                  <Label variant={secretsStatus.hasImgurClientId ? 'success' : 'danger'}>
                    {secretsStatus.hasImgurClientId ? 'Configured' : 'Missing'}
                  </Label>
                  {secretsStatus.hasImgurClientId && (
                    <Button
                      type="button"
                      size="small"
                      variant={clearImgurClientId ? 'danger' : 'default'}
                      onClick={() => {
                        setClearImgurClientId((prev) => !prev)
                        setImgurClientId('')
                      }}
                    >
                      {clearImgurClientId ? 'Will clear on save (Undo)' : 'Clear saved Client ID'}
                    </Button>
                  )}
                </div>
                <FormControl>
                  <FormControl.Label>Imgur Client ID</FormControl.Label>
                  <TextInput
                    block
                    type="password"
                    autoComplete="off"
                    disabled={clearImgurClientId}
                    value={imgurClientId}
                    onChange={(e) => setImgurClientId(e.target.value)}
                    placeholder={
                      secretsStatus.hasImgurClientId
                        ? `Saved (${secretsStatus.imgurClientIdPreview || '••••'}) — leave blank to keep`
                        : 'Paste Imgur Client ID'
                    }
                  />
                  <FormControl.Caption>
                    Write-only and never returned by the API. Env var <code>IMGUR_CLIENT_ID</code> remains supported as fallback.
                  </FormControl.Caption>
                </FormControl>
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', paddingTop: '8px', borderTop: '1px solid var(--borderColor-muted, #d8dee4)' }}>
              <Button type="submit" variant="primary" disabled={saving}>
                {saving ? 'Saving...' : 'Save Fallback Chain'}
              </Button>
            </div>
          </form>
        )}
      </div>
    </AdminLayout>
  )
}
