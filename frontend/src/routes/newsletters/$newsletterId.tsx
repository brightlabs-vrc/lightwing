import { createFileRoute, Link, useParams } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import {
  PixelButton,
  PixelContainer,
  PixelEmptyState,
  PixelStack,
  useToast,
} from '@pxlkit/ui-kit'
import { getPublicNewsletter } from '../../lib/public-api'
import { usePageHead } from '../../hooks/usePageHead'
import { buildSeoMeta } from '../../lib/seo'
import { NewsletterArticleView } from '../../components/NewsletterArticleView'
import { PixelSkeletonDetail } from '../../components/LoadingSkeleton'

export const Route = createFileRoute('/newsletters/$newsletterId')({
  ssr: 'data-only',
  loader: async ({ params }) => {
    try {
      const newsletter = await getPublicNewsletter(params.newsletterId)
      return { newsletter }
    } catch {
      return { newsletter: null }
    }
  },
  head: ({ loaderData }) => {
    const newsletter = loaderData?.newsletter
    return {
      meta: buildSeoMeta({
        title: newsletter
          ? `${newsletter.title} — ${newsletter.organizationName}`
          : 'Newsletter',
        description: newsletter?.summary || 'Organization newsletter on UmaKeiba.',
        image: newsletter?.thumbnailUrl || undefined,
        type: 'article',
      }),
    }
  },
  pendingComponent: () => (
    <PixelContainer maxWidth="lg" padding="md">
      <PixelSkeletonDetail />
    </PixelContainer>
  ),
  component: NewsletterDetailPage,
})

function NewsletterDetailPage() {
  const { newsletterId } = useParams({ from: '/newsletters/$newsletterId' })
  const loaderData = Route.useLoaderData()
  const { toast } = useToast()

  const { data: newsletter, isLoading, error } = useQuery({
    queryKey: ['public-newsletter', newsletterId],
    queryFn: () => getPublicNewsletter(newsletterId),
    enabled: Boolean(newsletterId),
    initialData: loaderData?.newsletter ?? undefined,
  })

  usePageHead({
    title: newsletter ? `${newsletter.title} — ${newsletter.organizationName}` : 'Newsletter',
    description: newsletter?.summary || 'Organization newsletter on UmaKeiba.',
    image: newsletter?.thumbnailUrl || undefined,
    type: 'article',
  })

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href)
      toast({ tone: 'green', title: 'Link copied to clipboard!' })
    } catch {
      toast({ tone: 'pink', title: 'Could not copy link.' })
    }
  }

  if (isLoading) {
    return (
      <PixelContainer maxWidth="lg" padding="md">
        <PixelSkeletonDetail />
      </PixelContainer>
    )
  }

  if (error || !newsletter) {
    return (
      <PixelContainer maxWidth="md" padding="md">
        <PixelEmptyState
          title="Newsletter Not Found"
          description="This newsletter does not exist or is no longer published."
          action={
            <PixelButton asChild variant="solid" tone="purple" size="sm">
              <Link to="/newsletters">BACK TO NEWSLETTERS</Link>
            </PixelButton>
          }
        />
      </PixelContainer>
    )
  }

  return (
    <PixelContainer maxWidth="lg" padding="md">
      <PixelStack gap={5}>
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <PixelButton asChild variant="ghost" tone="neutral" size="sm">
            <Link to="/newsletters">← ALL NEWSLETTERS</Link>
          </PixelButton>
          <PixelButton
            type="button"
            variant="outline"
            tone="cyan"
            size="sm"
            onClick={() => void handleCopyLink()}
          >
            COPY LINK
          </PixelButton>
        </div>

        <NewsletterArticleView
          title={newsletter.title}
          summary={newsletter.summary}
          thumbnailUrl={newsletter.thumbnailUrl}
          content={newsletter.content}
          status={newsletter.status}
          ownerType={newsletter.ownerType}
          organizationId={newsletter.organizationId}
          organizationName={newsletter.organizationName}
          organizationSlug={newsletter.organizationSlug}
          organizationLogo={newsletter.organizationLogo}
          authorId={newsletter.authorId}
          authorName={newsletter.authorName}
          authorSlug={newsletter.authorSlug}
          authorImage={newsletter.authorImage}
          authorSiteRole={newsletter.authorSiteRole}
          publishedAt={newsletter.publishedAt}
          editedAt={newsletter.editedAt}
          editedByUserId={newsletter.editedByUserId}
          editedByName={newsletter.editedByName}
          editedBySlug={newsletter.editedBySlug}
          editedBySiteRole={newsletter.editedBySiteRole}
          createdAt={newsletter.createdAt}
        />
      </PixelStack>
    </PixelContainer>
  )
}
