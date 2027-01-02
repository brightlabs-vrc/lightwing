import { useAuth } from '../../hooks/useAuth'
import { usePageHead } from '../../hooks/usePageHead'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { createFileRoute, Link } from '@tanstack/react-router'
import { useState, useEffect } from 'react'
import { requireAuth } from '../../lib/auth-guard'
import { getMyProfile, updateMyProfile } from '../../lib/public-api'
import { isValidUserSlug } from '../../lib/slugs'
import { isDiscordCdnUrl, RECOMMENDED_AVATAR_HOSTS_HINT } from '../../lib/image-urls'
import { DiscordLinkWarningModal } from '../../components/DiscordLinkWarningModal'
import { LosslessWebPUploadButton } from '../../components/LosslessWebPUploadButton'
import {
  PixelContainer,
  PixelStack,
  PixelCard,
  PixelInput,
  PixelButton,
  PixelSectionHeader,
  PixelAlert,
  PixelBadge,
  useToast,
} from '@pxlkit/ui-kit'
import { MarkdownEditor } from '../../components/MarkdownEditor'
import { StaffBadge, isSiteStaffRole } from '../../components/StaffBadge'
import { PixelSkeletonForm } from '../../components/LoadingSkeleton'

export const Route = createFileRoute('/profile/')({
  beforeLoad: async ({ location }) => {
    await requireAuth(location)
  },
  pendingComponent: () => (
    <PixelContainer maxWidth="full" padding="none">
      <PixelSkeletonForm />
    </PixelContainer>
  ),
  component: ProfilePage,
})

type AvatarMode = 'discord' | 'custom'

function inferAvatarMode(image: string | null | undefined): AvatarMode {
  if (!image || isDiscordCdnUrl(image) || image.includes('/api/avatars/')) return 'discord'
  return 'custom'
}

function ProfilePage() {
  usePageHead({
    title: 'Edit Profile',
    description: 'Manage your UmaKeiba participant profile details.',
  })

  const { session, refreshSession } = useAuth()
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const [biography, setBiography] = useState('')
  const [vrchatUsername, setVrchatUsername] = useState('')
  const [slug, setSlug] = useState('')
  const [avatarMode, setAvatarMode] = useState<AvatarMode>('discord')
  const [avatarUrl, setAvatarUrl] = useState('')
  const [avatarLoadError, setAvatarLoadError] = useState(false)
  const [discordWarningOpen, setDiscordWarningOpen] = useState(false)

  const {
    data: profile,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['my-profile', session?.user.id],
    queryFn: () => getMyProfile(session?.user.id ?? ''),
    enabled: !!session,
  })

  // Initialize form values when profile loads
  useEffect(() => {
    if (profile) {
      setBiography(profile.biography ?? '')
      setVrchatUsername(profile.vrchatUsername ?? '')
      setSlug(profile.slug ?? '')
      const mode = inferAvatarMode(profile.image)
      setAvatarMode(mode)
      setAvatarUrl(mode === 'custom' ? (profile.image ?? '') : '')
      setAvatarLoadError(false)
    }
  }, [profile])

  const updateMutation = useMutation({
    mutationFn: (data: {
      biography: string
      vrchatUsername: string
      slug: string
      image?: string | null
    }) =>
      updateMyProfile(
        session?.user.id ?? '',
        {
          biography: data.biography || null,
          vrchatUsername: data.vrchatUsername || null,
          slug: data.slug || undefined,
          image: data.image,
        },
        `Bearer ${session?.session.token ?? ''}`,
      ),
    onSuccess: async (updated) => {
      queryClient.setQueryData(['my-profile', session?.user.id], updated)
      const mode = inferAvatarMode(updated.image)
      setAvatarMode(mode)
      setAvatarUrl(mode === 'custom' ? (updated.image ?? '') : '')
      setAvatarLoadError(false)
      await refreshSession()
      toast({ tone: 'green', title: 'Profile updated successfully!' })
    },
  })

  if (isLoading) {
    return (
      <PixelContainer maxWidth="full" padding="none">
        <PixelSkeletonForm />
      </PixelContainer>
    )
  }

  if (isError) {
    return (
      <PixelContainer maxWidth="md" padding="md" className="py-10">
        <PixelCard className="bg-retro-surface border-2 border-retro-border-strong">
          <PixelStack gap={4}>
            <PixelAlert
              tone="red"
              message={
                error instanceof Error
                  ? error.message
                  : 'Unable to load your profile settings. Please try again.'
              }
            />
            <div className="flex justify-end">
              <PixelButton
                type="button"
                variant="solid"
                tone="purple"
                size="sm"
                onClick={() => {
                  void refetch()
                }}
              >
                RETRY
              </PixelButton>
            </div>
          </PixelStack>
        </PixelCard>
      </PixelContainer>
    )
  }

  const trimmedSlug = slug.trim()
  const trimmedAvatar = avatarUrl.trim()
  const previewDisplayName = vrchatUsername.trim() || profile?.name || session?.user.name || 'Participant'
  const publicSlug = profile?.slug || session?.user.id || ''
  const previewAvatarSrc =
    avatarMode === 'custom'
      ? trimmedAvatar || profile?.image || session?.user.image || '/fallback_avatar.jpg'
      : profile?.image || session?.user.image || '/fallback_avatar.jpg'

  const slugError =
    trimmedSlug && (trimmedSlug.length < 4 || trimmedSlug.length > 24)
      ? '@username must be between 4 and 24 characters.'
      : trimmedSlug && !isValidUserSlug(trimmedSlug)
        ? '@username must contain only lowercase letters, numbers, periods, dashes, and underscores.'
        : undefined

  const initialMode = inferAvatarMode(profile?.image)
  const initialAvatarUrl = initialMode === 'custom' ? (profile?.image ?? '') : ''
  const isDirty = Boolean(
    profile &&
      (biography !== (profile.biography ?? '') ||
        vrchatUsername.trim() !== (profile.vrchatUsername ?? '').trim() ||
        trimmedSlug !== (profile.slug ?? '').trim() ||
        avatarMode !== initialMode ||
        (avatarMode === 'custom' && trimmedAvatar !== initialAvatarUrl)),
  )

  const executeSave = () => {
    let imageUpdate: string | undefined
    if (avatarMode === 'discord') {
      if (initialMode === 'custom') {
        imageUpdate = ''
      }
    } else if (trimmedAvatar !== (profile?.image ?? '')) {
      imageUpdate = trimmedAvatar
    }
    updateMutation.mutate({
      biography,
      vrchatUsername: vrchatUsername.trim(),
      slug: trimmedSlug,
      image: imageUpdate,
    })
  }

  const handleSave = () => {
    if (slugError) {
      return
    }
    if (avatarMode === 'custom' && trimmedAvatar && trimmedAvatar !== (profile?.image ?? '') && isDiscordCdnUrl(trimmedAvatar)) {
      setDiscordWarningOpen(true)
      return
    }
    executeSave()
  }

  const handleReset = () => {
    if (!profile) return
    setBiography(profile.biography ?? '')
    setVrchatUsername(profile.vrchatUsername ?? '')
    setSlug(profile.slug ?? '')
    const mode = inferAvatarMode(profile.image)
    setAvatarMode(mode)
    setAvatarUrl(mode === 'custom' ? (profile.image ?? '') : '')
    setAvatarLoadError(false)
  }

  return (
    <PixelContainer maxWidth="full" padding="none" className="max-w-6xl mx-auto">
      <PixelStack gap={6}>
        {/* Header Bar */}
        <PixelCard className="bg-retro-surface border-2 border-retro-border-strong">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <PixelSectionHeader title="PROFILE SETTINGS" titleTone="purple" size="lg" />
            {publicSlug && (
              <PixelButton asChild variant="outline" tone="cyan" size="sm" className="w-full sm:w-auto justify-center shrink-0">
                <Link to="/$user" params={{ user: publicSlug }}>
                  VIEW PUBLIC PROFILE →
                </Link>
              </PixelButton>
            )}
          </div>
        </PixelCard>

        {updateMutation.isError && (
          <PixelAlert
            tone="red"
            message={updateMutation.error instanceof Error ? updateMutation.error.message : 'Failed to update profile'}
          />
        )}

        {/* Identity & Live Profile Card Preview */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
          <PixelCard className="lg:col-span-2 bg-retro-surface border-2 border-retro-border-strong">
            <PixelStack gap={5}>
              <PixelSectionHeader title="IDENTITY & ACCOUNT DETAILS" titleTone="cyan" size="sm" />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <PixelInput
                  label="DISCORD ACCOUNT NAME"
                  value={profile?.name ?? ''}
                  hint="Synced from your Discord account."
                  disabled
                />

                <PixelInput
                  label="VRCHAT USERNAME (DISPLAY NAME)"
                  placeholder="e.g. Minori"
                  hint="Shown as your primary display name on leaderboards and profiles."
                  value={vrchatUsername}
                  onChange={(e) => setVrchatUsername(e.target.value)}
                />
              </div>

              <PixelInput
                label="@USERNAME (CUSTOM PROFILE URL)"
                placeholder="e.g. participantname"
                hint="4–24 characters using lowercase letters, numbers, periods, dashes, and underscores."
                error={slugError}
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
              />

              {/* Avatar Source Toggle */}
              <PixelStack gap={3}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="font-pixel text-[11px] font-bold tracking-wider uppercase text-retro-muted">
                    AVATAR
                  </span>
                  <div
                    role="group"
                    aria-label="Avatar source"
                    className="inline-flex rounded border-2 border-retro-border-strong bg-retro-bg p-0.5 gap-0.5"
                  >
                    <button
                      type="button"
                      aria-pressed={avatarMode === 'discord'}
                      onClick={() => {
                        setAvatarMode('discord')
                        setAvatarLoadError(false)
                      }}
                      className={`px-3 py-1 rounded-sm font-pixel text-[10px] font-bold tracking-wider uppercase transition-colors cursor-pointer ${
                        avatarMode === 'discord'
                          ? 'bg-retro-purple text-white'
                          : 'text-retro-muted hover:text-retro-text'
                      }`}
                    >
                      DISCORD
                    </button>
                    <button
                      type="button"
                      aria-pressed={avatarMode === 'custom'}
                      onClick={() => {
                        setAvatarMode('custom')
                        setAvatarLoadError(false)
                      }}
                      className={`px-3 py-1 rounded-sm font-pixel text-[10px] font-bold tracking-wider uppercase transition-colors cursor-pointer ${
                        avatarMode === 'custom'
                          ? 'bg-retro-purple text-white'
                          : 'text-retro-muted hover:text-retro-text'
                      }`}
                    >
                      CUSTOM
                    </button>
                  </div>
                </div>

                {avatarMode === 'discord' ? (
                  <p className="font-sans text-xs text-retro-muted">
                    Using your Discord account avatar.
                  </p>
                ) : (
                  <PixelStack gap={2}>
                    <PixelInput
                      label="AVATAR URL"
                      placeholder="https://avatars.githubusercontent.com/u/..."
                      hint={RECOMMENDED_AVATAR_HOSTS_HINT}
                      value={avatarUrl}
                      onChange={(e) => {
                        setAvatarUrl(e.target.value)
                        setAvatarLoadError(false)
                      }}
                    />
                    {avatarLoadError && trimmedAvatar && (
                      <PixelAlert
                        tone="gold"
                        message="Could not load preview from this URL. Check that the link is publicly accessible or use the Upload button below."
                      />
                    )}
                    <div>
                      <LosslessWebPUploadButton
                        purpose="avatar"
                        onUploaded={(url) => {
                          setAvatarUrl(url)
                          setAvatarLoadError(false)
                        }}
                        disabled={updateMutation.isPending}
                      />
                    </div>
                  </PixelStack>
                )}
              </PixelStack>
            </PixelStack>
          </PixelCard>

          {/* Live Profile Card Preview */}
          <PixelCard className="bg-retro-surface border-2 border-retro-border-strong">
            <PixelStack gap={4}>
              <PixelSectionHeader title="LIVE PROFILE PREVIEW" titleTone="gold" size="sm" />

              <div className="p-4 rounded bg-retro-bg border-2 border-retro-border space-y-3">
                <div className="flex items-center gap-3.5 min-w-0">
                  <img
                    src={previewAvatarSrc}
                    alt={previewDisplayName}
                    onError={(e) => {
                      e.currentTarget.src = '/fallback_avatar.jpg'
                      if (avatarMode === 'custom' && trimmedAvatar) {
                        setAvatarLoadError(true)
                      }
                    }}
                    className="w-14 h-14 rounded-full border-2 border-retro-border bg-retro-surface object-cover shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="font-pixel text-sm font-bold text-retro-text truncate">
                      {previewDisplayName}
                    </div>
                    <div className="font-sans text-xs text-retro-muted font-semibold truncate">
                      @{trimmedSlug || 'username'}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap pt-2 border-t border-retro-border">
                  {profile?.classTier && profile.classTier !== 'PRE_OP' && profile.classTier !== 'OP' ? (
                    <PixelBadge tone="purple">{profile.classTier}</PixelBadge>
                  ) : (
                    <PixelBadge tone="cyan">OPEN CLASS</PixelBadge>
                  )}
                  {isSiteStaffRole(profile?.siteRole) && <StaffBadge />}
                </div>

                <div className="font-mono text-[11px] text-retro-muted truncate">
                  umakeiba.com/{trimmedSlug || 'username'}
                </div>
              </div>
            </PixelStack>
          </PixelCard>
        </div>

        {/* Biography */}
        <PixelCard className="bg-retro-surface border-2 border-retro-border-strong">
          <PixelStack gap={4}>
            <PixelSectionHeader
              title="BIOGRAPHY"
              titleTone="purple"
              size="sm"
            />
            <MarkdownEditor
              value={biography}
              onChange={setBiography}
              minHeight="280px"
              defaultMode="split"
              placeholder="Tell us about yourself..."
              previewFallbackText="No biography details provided yet."
            />

            <div className="flex flex-wrap items-center justify-end gap-3 pt-4 border-t border-retro-border">
              <PixelButton
                type="button"
                variant="ghost"
                tone="neutral"
                size="md"
                disabled={!isDirty || updateMutation.isPending}
                onClick={handleReset}
              >
                RESET CHANGES
              </PixelButton>
              <PixelButton
                type="button"
                variant="solid"
                tone="purple"
                size="md"
                loading={updateMutation.isPending}
                disabled={!isDirty || updateMutation.isPending || Boolean(slugError)}
                onClick={handleSave}
              >
                {updateMutation.isPending ? 'SAVING...' : 'SAVE PROFILE CHANGES'}
              </PixelButton>
            </div>
          </PixelStack>
        </PixelCard>
      </PixelStack>

      {isDirty && (
        <div
          role="region"
          aria-label="Unsaved changes"
          className="sticky bottom-4 z-30 mt-6 p-3 sm:p-4 bg-retro-surface/95 backdrop-blur border-2 border-retro-primary rounded shadow-xl flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2">
            <PixelBadge tone="gold">UNSAVED CHANGES</PixelBadge>
            <span className="font-sans text-xs text-retro-muted hidden sm:inline">
              You have unsaved edits to your profile.
            </span>
          </div>
          <div className="flex items-center gap-2">
            <PixelButton
              type="button"
              variant="ghost"
              tone="neutral"
              size="sm"
              disabled={updateMutation.isPending}
              onClick={handleReset}
            >
              DISCARD
            </PixelButton>
            <PixelButton
              type="button"
              variant="solid"
              tone="purple"
              size="sm"
              loading={updateMutation.isPending}
              disabled={updateMutation.isPending || Boolean(slugError)}
              onClick={handleSave}
            >
              {updateMutation.isPending ? 'SAVING...' : 'SAVE CHANGES'}
            </PixelButton>
          </div>
        </div>
      )}

      <DiscordLinkWarningModal
        open={discordWarningOpen}
        url={trimmedAvatar}
        assetLabel="avatar"
        onCancel={() => setDiscordWarningOpen(false)}
        onProceed={() => {
          setDiscordWarningOpen(false)
          executeSave()
        }}
      />
    </PixelContainer>
  )
}
