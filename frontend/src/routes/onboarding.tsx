import { useAuth } from '../hooks/useAuth'
import { usePageHead } from '../hooks/usePageHead'
import { useMutation } from '@tanstack/react-query'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { requireAuth } from '../lib/auth-guard'
import { updateMyProfile } from '../lib/public-api'
import {
  PixelAlert,
  PixelContainer,
  PixelStack,
  PixelCard,
  PixelInput,
  PixelButton,
  PixelSectionHeader,
} from '@pxlkit/ui-kit'

interface OnboardingSearch {
  redirect?: string
}

function sanitizeRedirect(raw: string | undefined): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//')) {
    return '/events'
  }
  return raw
}

export const Route = createFileRoute('/onboarding')({
  validateSearch: (search: Record<string, unknown>): OnboardingSearch => ({
    redirect: typeof search.redirect === 'string' ? search.redirect : undefined,
  }),
  beforeLoad: async ({ location }) => {
    await requireAuth(location)
  },
  component: OnboardingPage,
})

function OnboardingPage() {
  usePageHead({
    title: 'Onboarding',
    description: 'Complete your participant onboarding on UmaKeiba.',
  })

  const { session, refreshSession, signOutUser } = useAuth()
  const search = Route.useSearch()
  const navigate = useNavigate()
  const redirectPath = sanitizeRedirect(search.redirect)
  const [vrchatUsername, setVrchatUsername] = useState('')
  const [validationError, setValidationError] = useState<string | null>(null)

  const updateMutation = useMutation({
    mutationFn: (username: string) =>
      updateMyProfile(
        session?.user.id ?? '',
        { vrchatUsername: username },
        `Bearer ${session?.session.token ?? ''}`,
      ),
    onSuccess: async () => {
      await refreshSession()
      await navigate({ to: redirectPath })
    },
  })

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    const trimmed = vrchatUsername.trim()
    if (!trimmed) {
      setValidationError('Please enter your VRChat username (cannot be blank).')
      return
    }
    setValidationError(null)
    updateMutation.mutate(trimmed)
  }

  const errorMessage =
    validationError ??
    (updateMutation.isError
      ? updateMutation.error instanceof Error
        ? updateMutation.error.message
        : 'Failed to save your VRChat username. Please try again.'
      : null)

  return (
    <PixelContainer maxWidth="md" padding="lg" className="py-10 sm:py-16 flex items-center justify-center">
      <PixelCard className="w-full">
        <PixelStack gap={4}>
          <PixelSectionHeader
            title="WELCOME TO UMAKEIBA!"
            titleTone="purple"
            size="md"
            description="Please set your VRChat username to complete your profile."
          />

          {session && (
            <div className="flex items-center justify-between gap-2 flex-wrap px-3 py-2 rounded bg-retro-bg border border-retro-border text-xs font-sans">
              <span className="text-retro-muted">
                Signed in as <strong className="text-retro-text">{session.user.name}</strong>
              </span>
              <button
                type="button"
                onClick={() => {
                  void signOutUser('/auth')
                }}
                className="text-retro-primary hover:underline font-semibold cursor-pointer"
              >
                Not you? Sign out
              </button>
            </div>
          )}

          {errorMessage && <PixelAlert tone="red" message={errorMessage} />}

          <form onSubmit={handleSubmit} className="space-y-4">
            <PixelInput
              label="VRCHAT USERNAME"
              placeholder="e.g. user123"
              hint="Your VRChat username is displayed on leaderboards, race rosters, and your public racer profile."
              value={vrchatUsername}
              onChange={(e) => {
                setVrchatUsername(e.target.value)
                if (validationError) setValidationError(null)
              }}
              autoFocus
              required
            />

            <PixelButton
              type="submit"
              variant="solid"
              tone="green"
              className="w-full"
              loading={updateMutation.isPending}
              disabled={updateMutation.isPending}
            >
              {updateMutation.isPending ? 'SAVING...' : 'CONTINUE'}
            </PixelButton>
          </form>
        </PixelStack>
      </PixelCard>
    </PixelContainer>
  )
}
