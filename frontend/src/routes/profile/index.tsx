import { useAuth } from '../../hooks/useAuth'
import { usePageHead } from '../../hooks/usePageHead'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { createFileRoute, Link } from '@tanstack/react-router'
import { useState, useEffect, useRef } from 'react'
import { requireAuth } from '../../lib/auth-guard'
import { getMyProfile, updateMyProfile } from '../../lib/public-api'
import { isValidUserSlug } from '../../lib/slugs'
import { isDiscordCdnUrl, RECOMMENDED_AVATAR_HOSTS_HINT } from '../../lib/image-urls'
import { getPublicUploadConfig, uploadImage } from '../../lib/upload-api'
import { encodeFileToLosslessWebP } from '../../lib/webp-encoder'
import { DiscordLinkWarningModal } from '../../components/DiscordLinkWarningModal'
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
import { StaffBadge } from '../../components/StaffBadge'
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

function ProfilePage() {
  usePageHead({
    title: 'Edit Profile',
    description: 'Manage your UmaKeiba participant profile details.',
  })

  const { session } = useAuth()
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const [biography, setBiography] = useState('')
  const [vrchatUsername, setVrchatUsername] = useState('')
  const [slug, setSlug] = useState('')
  const [avatarUrl, setAvatarUrl] = useState('')
  const [uploadingAvatar, setUploadingAvatar] = useState(false)
  const [discordWarningOpen, setDiscordWarningOpen] = useState(false)

  const { data: profile, isLoading } = useQuery({
    queryKey: ['my-profile', session?.user.id],
    queryFn: () => getMyProfile(session?.user.id ?? ''),
    enabled: !!session,
  })

  const { data: uploadConfig } = useQuery({
    queryKey: ['public-upload-config'],
    queryFn: getPublicUploadConfig,
    staleTime: 60_000,
  })

  // Initialize form values when profile loads
  useEffect(() => {
    if (profile) {
      setBiography(profile.biography ?? '')
      setVrchatUsername(profile.vrchatUsername ?? '')
      setSlug(profile.slug ?? '')
      setAvatarUrl(profile.image ?? '')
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
    onSuccess: (updated) => {
      queryClient.setQueryData(['my-profile', session?.user.id], updated)
      setAvatarUrl(updated.image ?? '')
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

  const trimmedSlug = slug.trim()
  const trimmedAvatar = avatarUrl.trim()
  const previewDisplayName = vrchatUsername.trim() || profile?.name || session?.user.name || 'Participant'
  const publicSlug = profile?.slug || session?.user.id || ''
  const previewAvatarSrc = trimmedAvatar || profile?.image || session?.user.image || '/fallback_avatar.jpg'

  const executeSave = () => {
    const avatarChanged = trimmedAvatar !== (profile?.image ?? '')
    updateMutation.mutate({
      biography,
      vrchatUsername: vrchatUsername.trim(),
      slug: trimmedSlug,
      image: avatarChanged ? trimmedAvatar : undefined,
    })
  }

  const handleSave = () => {
    if (trimmedSlug && (trimmedSlug.length < 4 || trimmedSlug.length > 24)) {
      toast({ tone: 'red', title: '@username must be between 4 and 24 characters.' })
      return
    }
    if (trimmedSlug && !isValidUserSlug(trimmedSlug)) {
      toast({ tone: 'red', title: '@username must contain only lowercase letters, numbers, periods, dashes, and underscores.' })
      return
    }
    const avatarChanged = trimmedAvatar !== (profile?.image ?? '')
    if (avatarChanged && trimmedAvatar && isDiscordCdnUrl(trimmedAvatar)) {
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
    setAvatarUrl(profile.image ?? '')
  }

  const handleUseDiscordAvatar = () => {
    updateMutation.mutate({
      biography,
      vrchatUsername: vrchatUsername.trim(),
      slug: trimmedSlug,
      image: '',
    })
  }

  const handleAvatarFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setUploadingAvatar(true)
    try {
      const encoded = await encodeFileToLosslessWebP(file, { maxWidth: 256, maxHeight: 256 })
      const uploaded = await uploadImage({
        purpose: 'avatar',
        contentType: 'image/webp',
        dataBase64: encoded.base64,
      })
      setAvatarUrl(uploaded.url)
      toast({
        tone: 'green',
        title: `Encoded lossless WebP (${Math.round(encoded.byteLength / 1024)} KB) — click Save to apply.`,
      })
    } catch (err) {
      toast({
        tone: 'red',
        title: err instanceof Error ? err.message : 'Failed to upload avatar',
      })
    } finally {
      setUploadingAvatar(false)
    }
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
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
              />

              <PixelStack gap={2}>
                <PixelInput
                  label="AVATAR URL (OPTIONAL)"
                  placeholder="https://avatars.githubusercontent.com/u/..."
                  hint={RECOMMENDED_AVATAR_HOSTS_HINT}
                  value={avatarUrl}
                  onChange={(e) => setAvatarUrl(e.target.value)}
                />
                <div className="flex flex-wrap items-center gap-2">
                  {uploadConfig?.enabled && (
                    <>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={(e) => void handleAvatarFileChange(e)}
                      />
                      <PixelButton
                        type="button"
                        variant="outline"
                        tone="purple"
                        size="sm"
                        loading={uploadingAvatar}
                        disabled={uploadingAvatar || updateMutation.isPending}
                        onClick={() => fileInputRef.current?.click()}
                      >
                        {uploadingAvatar ? 'ENCODING WEBP...' : 'UPLOAD LOSSLESS WEBP'}
                      </PixelButton>
                    </>
                  )}
                  <PixelButton
                    type="button"
                    variant="ghost"
                    tone="cyan"
                    size="sm"
                    disabled={updateMutation.isPending || uploadingAvatar}
                    onClick={handleUseDiscordAvatar}
                  >
                    USE DISCORD AVATAR
                  </PixelButton>
                </div>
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
                  {profile?.siteRole === 'SITE_ADMIN' && <StaffBadge />}
                </div>

                <div className="font-mono text-[11px] text-retro-muted truncate">
                  umakeiba.com/@{trimmedSlug || 'username'}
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
                disabled={updateMutation.isPending}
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
                disabled={updateMutation.isPending}
                onClick={handleSave}
              >
                {updateMutation.isPending ? 'SAVING...' : 'SAVE PROFILE CHANGES'}
              </PixelButton>
            </div>
          </PixelStack>
        </PixelCard>
      </PixelStack>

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
