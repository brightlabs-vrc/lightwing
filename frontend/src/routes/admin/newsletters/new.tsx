import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { useAuth } from '../../../hooks/useAuth'
import { requireAdminPanel } from '../../../lib/auth-guard'
import {
  createNewsletter,
  listAdminOrganizations,
  listAdminTeams,
} from '../../../lib/admin-api'
import { AdminLayout } from '../-AdminLayout'
import {
  AdminNewsletterComposer,
  type AdminNewsletterFormValues,
  type PublisherOption,
} from '../../../components/admin/AdminNewsletterComposer'

export const Route = createFileRoute('/admin/newsletters/new')({
  validateSearch: (search: Record<string, unknown>) => ({
    ownerId: typeof search.ownerId === 'string' ? search.ownerId : '',
  }),
  beforeLoad: async ({ location }) => {
    await requireAdminPanel(location)
  },
  component: AdminNewNewsletterPage,
})

function AdminNewNewsletterPage() {
  const { ownerId: defaultOwnerId } = Route.useSearch()
  const navigate = useNavigate()
  const { session } = useAuth()

  const [publisherOptions, setPublisherOptions] = useState<PublisherOption[]>([])
  const [loadingPublishers, setLoadingPublishers] = useState(true)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    async function loadPublishers() {
      setLoadingPublishers(true)
      try {
        const [orgsRes, teamsRes] = await Promise.all([
          listAdminOrganizations('', 100, 0).catch(() => ({ organizations: [], total: 0 })),
          listAdminTeams('', 100, 0).catch(() => ({ teams: [], total: 0 })),
        ])
        if (!active) return
        const opts: PublisherOption[] = [
          ...(orgsRes.organizations || []).map((o) => ({
            id: o.id,
            name: o.name,
            ownerType: 'ORGANIZATION' as const,
          })),
          ...(teamsRes.teams || [])
            .filter((t) => t.status === 'APPROVED')
            .map((t) => ({
              id: t.id,
              name: t.name,
              ownerType: 'TEAM' as const,
            })),
        ]
        setPublisherOptions(opts)
      } finally {
        if (active) setLoadingPublishers(false)
      }
    }
    void loadPublishers()
    return () => {
      active = false
    }
  }, [])

  async function handleCreate(values: AdminNewsletterFormValues) {
    setSaving(true)
    setFormError(null)
    try {
      const created = await createNewsletter({
        organizationId: values.organizationId,
        title: values.title,
        summary: values.summary,
        thumbnailUrl: values.thumbnailUrl,
        content: values.content,
        status: values.status,
      })
      await navigate({
        to: '/admin/newsletters/$newsletterId',
        params: { newsletterId: created.id },
      })
    } catch (cause) {
      setFormError(cause instanceof Error ? cause.message : 'Failed to create newsletter')
    } finally {
      setSaving(false)
    }
  }

  return (
    <AdminLayout
      title="New Newsletter"
      subtitle="Compose a newsletter with live side-by-side Markdown preview and cover banner upload."
      breadcrumbs={[
        { label: 'Admin', to: '/admin' },
        { label: 'Newsletters', to: '/admin/newsletters' },
        { label: 'New Newsletter' },
      ]}
    >
      <AdminNewsletterComposer
        mode="create"
        defaultPublisherId={defaultOwnerId}
        publisherOptions={publisherOptions}
        loadingPublishers={loadingPublishers}
        authorName={session?.user?.name || 'Site Administrator'}
        saving={saving}
        formError={formError}
        onClearError={() => setFormError(null)}
        onCancel={() =>
          void navigate({ to: '/admin/newsletters', search: { ownerId: defaultOwnerId || '' } })
        }
        onSubmit={handleCreate}
      />
    </AdminLayout>
  )
}
