import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import {
  PixelAlert,
  PixelBadge,
  PixelButton,
  PixelCard,
  PixelContainer,
  PixelSpinner,
  PixelStack,
} from '@pxlkit/ui-kit'
import { useAuth } from '../hooks/useAuth'
import { usePageHead } from '../hooks/usePageHead'
import { buildSeoMeta } from '../lib/seo'
import { isMockMode } from '../lib/auth'
import { EventBanner } from '../components/EventBanner'

interface AuthSearch {
  redirect?: string
  error?: string
  error_description?: string
}

export const Route = createFileRoute('/auth')({
  ssr: 'data-only',
  head: () => ({
    meta: buildSeoMeta({
      title: 'Sign In',
      description: 'Sign in to your UmaKeiba account.',
    }),
  }),
  validateSearch: (search: Record<string, unknown>): AuthSearch => ({
    redirect: typeof search.redirect === 'string' ? search.redirect : undefined,
    error: typeof search.error === 'string' ? search.error : undefined,
    error_description: typeof search.error_description === 'string' ? search.error_description : undefined,
  }),
  component: AuthPage,
})

function sanitizeRedirect(raw: string | undefined): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//')) {
    return '/'
  }
  return raw
}

function humanizeDestination(path: string): string {
  if (path === '/') return 'Home'
  if (path === '/events' || path.startsWith('/events/')) return 'Events'
  if (path === '/profile' || path.startsWith('/profile/')) return 'Profile Settings'
  if (path === '/admin' || path.startsWith('/admin/')) return 'Admin Panel'
  if (path === '/leaderboard' || path.startsWith('/leaderboard/')) return 'Leaderboard'
  if (path === '/teams' || path.startsWith('/teams/')) return 'Teams'
  return path
}

function AuthPage() {
  usePageHead({
    title: 'Sign In',
    description: 'Sign in to your UmaKeiba account.',
  })

  const { session, loading, startDiscordSignIn, signOutUser } = useAuth()
  const [signingIn, setSigningIn] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const [signInError, setSignInError] = useState<string | null>(null)
  const search = Route.useSearch()
  const navigate = useNavigate()
  const redirectPath = sanitizeRedirect(search.redirect)
  const destinationLabel = humanizeDestination(redirectPath)
  const isForbidden = search.error === 'forbidden'

  // Once authenticated, check if onboarding is needed and redirect accordingly.
  // Do NOT auto-redirect when error=forbidden to prevent a redirect loop.
  useEffect(() => {
    if (!loading && session && !isForbidden) {
      if (!session.user.vrchatUsername || session.user.vrchatUsername.trim() === '') {
        void navigate({ to: '/onboarding', search: { redirect: redirectPath } })
        return
      }
      void navigate({ to: redirectPath })
    }
  }, [loading, session, isForbidden, navigate, redirectPath])

  const handleDiscordSignIn = async () => {
    setSigningIn(true)
    setSignInError(null)
    try {
      await startDiscordSignIn(redirectPath)
    } catch (err) {
      const detail = err instanceof Error && err.message ? `: ${err.message}` : ''
      setSignInError(`Unable to start Discord sign-in${detail}. Please try again.`)
      setSigningIn(false)
    }
  }

  const handleSignOutSwitch = async () => {
    setSigningOut(true)
    setSignInError(null)
    try {
      await signOutUser('/auth')
    } catch (err) {
      setSignInError(err instanceof Error ? err.message : 'Unable to sign out. Please try again.')
      setSigningOut(false)
    }
  }

  const errorMessage =
    signInError ??
    (isForbidden
      ? 'Your account is authenticated, but it does not currently have SITE_ADMIN privileges.'
      : search.error === 'oauth' ||
          search.error === 'state_mismatch' ||
          search.error === 'state_security_mismatch'
        ? `Discord authentication failed${search.error_description ? `: ${search.error_description}` : ` (${search.error})`}. This usually happens when the login session expires between steps or is interrupted. Please try signing in again.`
        : search.error
          ? `Authentication error: ${search.error}. Please try signing in again.`
          : null)

  return (
    <PixelContainer maxWidth="sm" padding="md" className="py-6 sm:py-12">
      <PixelCard className="bg-retro-surface border-2 border-retro-border-strong overflow-hidden">
        {/* Retro Hero Header */}
        <div className="-mx-4 -mt-4 mb-6 relative h-44 border-b-2 border-retro-border-strong overflow-hidden flex flex-col justify-end">
          <div className="absolute inset-0">
            <EventBanner
              id="umakeiba-auth-header"
              name="UmaKeiba"
              classRestriction="OP"
              tag="OFFICIAL"
              variant="hero"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/55 to-black/25" />
          </div>

          <div className="relative z-10 p-6 flex flex-col gap-3">
            <div className="flex items-center gap-2.5">
              <img src="/favicon.png" alt="UmaKeiba" className="w-7 h-7" />
              <PixelBadge tone="purple">UMAKEIBA ACCOUNT</PixelBadge>
            </div>
            <div>
              <h1 className="font-pixel text-xl sm:text-2xl font-bold text-white tracking-wide">
                {isForbidden ? 'ACCESS DENIED' : 'SIGN IN TO UMAKEIBA'}
              </h1>
              {!isForbidden && (
                <div className="flex items-center gap-2 mt-2 flex-wrap">
                  <span className="font-sans text-xs text-gray-300">Continue to</span>
                  <PixelBadge tone="cyan">{destinationLabel}</PixelBadge>
                </div>
              )}
            </div>
          </div>
        </div>

        <PixelStack gap={5}>
          {isMockMode() ? (
            <PixelAlert
              tone="gold"
              message="Mock mode is enabled. Sign-in uses local browser state and does not call Encore."
            />
          ) : null}

          {errorMessage ? <PixelAlert tone="red" message={errorMessage} /> : null}

          {loading ? (
            <div className="py-8 flex flex-col items-center gap-3 text-center">
              <PixelSpinner size="md" />
              <p className="font-pixel text-xs text-retro-muted">CHECKING YOUR SESSION...</p>
            </div>
          ) : null}

          {!loading && session && !search.error ? (
            <div className="py-8 flex flex-col items-center gap-3 text-center">
              <PixelSpinner size="md" />
              <p className="font-pixel text-xs text-retro-muted">REDIRECTING...</p>
            </div>
          ) : null}

          {!loading && session && isForbidden ? (
            <PixelStack gap={4}>
              <div className="p-4 rounded bg-retro-bg border-2 border-retro-border space-y-1.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <p className="font-pixel text-sm text-retro-text font-bold">
                    {session.user.vrchatUsername ?? session.user.name}
                  </p>
                  <PixelBadge tone="red">ACCESS DENIED</PixelBadge>
                </div>
                <p className="font-sans text-xs text-retro-muted">{session.user.email}</p>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5">
                <PixelButton asChild variant="solid" tone="purple" size="md" className="flex-1 justify-center">
                  <Link to="/">GO HOME</Link>
                </PixelButton>
                <PixelButton
                  type="button"
                  variant="outline"
                  tone="red"
                  size="md"
                  loading={signingOut}
                  disabled={signingOut}
                  onClick={() => {
                    void handleSignOutSwitch()
                  }}
                  className="flex-1 justify-center"
                >
                  {signingOut ? 'SIGNING OUT...' : 'SIGN OUT & SWITCH ACCOUNT'}
                </PixelButton>
              </div>
            </PixelStack>
          ) : null}

          {!loading && session && search.error && !isForbidden ? (
            <PixelStack gap={4}>
              <div className="p-4 rounded bg-retro-bg border-2 border-retro-border space-y-1.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <p className="font-pixel text-sm text-retro-text font-bold">
                    {session.user.vrchatUsername ?? session.user.name}
                  </p>
                  <PixelBadge tone="green">
                    {session.user.siteRole ?? 'USER'} ACTIVE
                  </PixelBadge>
                </div>
                <p className="font-sans text-xs text-retro-muted">{session.user.email}</p>
              </div>

              <PixelButton asChild variant="solid" tone="purple" size="md" className="w-full">
                <Link to={redirectPath}>CONTINUE TO {destinationLabel.toUpperCase()}</Link>
              </PixelButton>
            </PixelStack>
          ) : null}

          {!loading && !session ? (
            <PixelStack gap={4}>
              <p className="font-sans text-sm text-retro-muted leading-relaxed">
                Authenticate with your Discord account to register for competitive racing events,
                manage teams, and track your seasonal standings.
              </p>

              <PixelButton
                type="button"
                variant="solid"
                tone="purple"
                size="lg"
                loading={signingIn}
                disabled={signingIn}
                onClick={() => {
                  void handleDiscordSignIn()
                }}
                className="w-full"
              >
                <span className="inline-flex items-center justify-center gap-2.5">
                  <i className="hn hn-discord text-lg shrink-0" aria-hidden="true" />
                  <span>{signingIn ? 'REDIRECTING TO DISCORD...' : 'CONTINUE WITH DISCORD'}</span>
                </span>
              </PixelButton>

              <div className="pt-2 border-t border-retro-border flex justify-center">
                <PixelButton asChild variant="ghost" tone="neutral" size="sm">
                  <Link to="/">← BACK TO HOME</Link>
                </PixelButton>
              </div>
            </PixelStack>
          ) : null}
        </PixelStack>
      </PixelCard>
    </PixelContainer>
  )
}
