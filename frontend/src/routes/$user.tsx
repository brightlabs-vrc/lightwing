import { createFileRoute, Link, useParams } from '@tanstack/react-router'
import {
  PixelContainer,
  PixelEmptyState,
  PixelButton,
} from '@pxlkit/ui-kit'
import { getPublicUserProfile, getPublicTeamProfile } from '../lib/public-api'
import { buildSeoMeta } from '../lib/seo'
import { UserProfileView } from '../components/UserProfileView'
import { TeamProfileView } from '../components/TeamProfileView'
import { PixelSkeletonProfile } from '../components/LoadingSkeleton'

export const Route = createFileRoute('/$user')({
  ssr: 'data-only',
  loader: async ({ params }) => {
    try {
      const u = await getPublicUserProfile(params.user)
      if (u) {
        return { userProfile: u, teamProfile: null }
      }
    } catch {
      // User not found, try team profile
    }

    try {
      const t = await getPublicTeamProfile(params.user)
      if (t) {
        return { userProfile: null, teamProfile: t }
      }
    } catch {
      // Neither user nor team found
    }

    return { userProfile: null, teamProfile: null }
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

    const team = loaderData?.teamProfile
    if (team) {
      const isOrg =
        team.isOrganization ??
        (!team.primaryOrganizationId || team.primaryOrganizationId === team.id)
      return {
        meta: buildSeoMeta({
          title: team.name,
          description:
            team.description ||
            `${isOrg ? 'Organization' : 'Team'} profile for ${team.name} on UmaKeiba.`,
          image: team.logo || undefined,
          type: 'website',
        }),
      }
    }

    return {
      meta: buildSeoMeta({
        title: `@${params.user}`,
        description: `No user or team profile found for "@${params.user}".`,
      }),
    }
  },
  pendingComponent: () => (
    <PixelContainer maxWidth="full" padding="none" className="max-w-6xl mx-auto">
      <PixelSkeletonProfile />
    </PixelContainer>
  ),
  component: DynamicProfilePage,
})

export function DynamicProfilePage() {
  const { user: userOrSlug } = useParams({ from: '/$user' })
  const loaderData = Route.useLoaderData()

  if (loaderData?.userProfile) {
    return <UserProfileView user={loaderData.userProfile} />
  }

  if (loaderData?.teamProfile) {
    return <TeamProfileView team={loaderData.teamProfile} />
  }

  return (
    <PixelContainer maxWidth="md" padding="md">
      <PixelEmptyState
        title="Profile Not Found"
        description={`No user or team profile found for "@${userOrSlug}".`}
        action={
          <PixelButton asChild variant="solid" tone="purple" size="sm">
            <Link to="/leaderboard">GO TO LEADERBOARD</Link>
          </PixelButton>
        }
      />
    </PixelContainer>
  )
}
