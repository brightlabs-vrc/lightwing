import { createFileRoute, Link, useParams } from '@tanstack/react-router'
import {
  PixelContainer,
  PixelEmptyState,
  PixelButton,
} from '@pxlkit/ui-kit'
import { getPublicUserProfile } from '../../lib/public-api'
import { buildSeoMeta } from '../../lib/seo'
import { UserProfileView } from '../../components/UserProfileView'
import { PixelSkeletonProfile } from '../../components/LoadingSkeleton'

export const Route = createFileRoute('/u/$user')({
  ssr: 'data-only',
  loader: async ({ params }) => {
    try {
      const userProfile = await getPublicUserProfile(params.user)
      return { userProfile }
    } catch {
      return { userProfile: null }
    }
  },
  head: ({ loaderData, params }) => {
    const user = loaderData?.userProfile
    if (user) {
      const displayName = user.vrchatUsername || user.name
      return {
        meta: buildSeoMeta({
          title: displayName,
          description:
            user.biography || `User profile for ${displayName} on UmaKeiba.`,
          image: user.image || undefined,
          type: 'profile',
        }),
      }
    }
    return {
      meta: buildSeoMeta({
        title: `@${params.user}`,
        description: `No user profile found for "@${params.user}".`,
      }),
    }
  },
  pendingComponent: () => (
    <PixelContainer maxWidth="full" padding="none" className="max-w-6xl mx-auto">
      <PixelSkeletonProfile />
    </PixelContainer>
  ),
  component: UserProfilePage,
})

export function UserProfilePage() {
  const { user: userOrSlug } = useParams({ from: '/u/$user' })
  const loaderData = Route.useLoaderData()

  if (loaderData?.userProfile) {
    return <UserProfileView user={loaderData.userProfile} />
  }

  return (
    <PixelContainer maxWidth="md" padding="md">
      <PixelEmptyState
        title="User Not Found"
        description={`No user profile found for "@${userOrSlug}".`}
        action={
          <PixelButton asChild variant="solid" tone="purple" size="sm">
            <Link to="/leaderboard">GO TO LEADERBOARD</Link>
          </PixelButton>
        }
      />
    </PixelContainer>
  )
}
