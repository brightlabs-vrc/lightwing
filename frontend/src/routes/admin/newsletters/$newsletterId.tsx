import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useCallback, useEffect, useState } from 'react'
import { Button } from '@primer/react'
import { ArrowLeftIcon, LinkExternalIcon, SyncIcon } from '@primer/octicons-react'
import { requireAdminPanel } from '../../../lib/auth-guard'
import {
  deleteNewsletter,
  getAdminNewsletter,
  updateNewsletter,
} from '../../../lib/admin-api'
import { AdminLayout } from '../-AdminLayout'
import { AlertBanner } from '../../../components/AlertBanner'
import { PrimerSkeletonDetail } from '../../../components/LoadingSkeleton'
import { DangerZoneDeleteDialog } from '../../../components/DangerZoneDeleteDialog'
import {
  AdminNewsletterComposer,
  type AdminNewsletterFormValues,
} from '../../../components/admin/AdminNewsletterComposer'
import type { teammanager } from '../../../lib/client'

export const Route = createFileRoute('/admin/newsletters/$newsletterId')({
  beforeLoad: async ({ location }) => {
    await requireAdminPanel(location)
  },
  component: AdminEditNewsletterPage,
})

function AdminEditNewsletterPage() {
  const { newsletterId } = Route.useParams()
  const navigate = useNavigate()

  const [newsletter, setNewsletter] = useState<teammanager.Newsletter | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  const loadNewsletter = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const data = await getAdminNewsletter(newsletterId)
      setNewsletter(data)
    } catch (cause) {
      setLoadError(cause instanceof Error ? cause.message : 'Unable to load newsletter')
    } finally {
      setLoading(false)
    }
  }, [newsletterId])

  useEffect(() => {
    void loadNewsletter()
  }, [loadNewsletter])

  async function handleSave(values: AdminNewsletterFormValues) {
    if (!newsletter) return
    setSaving(true)
    setFormError(null)
    setSuccess(null)
    try {
      const updated = await updateNewsletter({
        id: newsletter.id,
        title: values.title,
        summary: values.summary,
        clearSummary: !values.summary,
        thumbnailUrl: values.thumbnailUrl,
        clearThumbnail: !values.thumbnailUrl,
        content: values.content,
        status: values.status,
      })
      setNewsletter(updated)
      setSuccess(
        values.status === 'PUBLISHED'
          ? `Saved and published "${updated.title}".`
          : `Saved "${updated.title}" as draft.`,
      )
    } catch (cause) {
      setFormError(cause instanceof Error ? cause.message : 'Failed to save newsletter')
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete() {
    if (!newsletter) return
    await deleteNewsletter(newsletter.id)
    await navigate({ to: '/admin/newsletters', search: { ownerId: '' } })
  }

  return (
    <AdminLayout
      title={newsletter ? `Edit: ${newsletter.title}` : 'Edit Newsletter'}
      subtitle={
        newsletter
          ? `${newsletter.organizationName} • Original author: ${newsletter.authorName}`
          : 'Edit newsletter content, cover image, and publication status.'
      }
      breadcrumbs={[
        { label: 'Admin', to: '/admin' },
        { label: 'Newsletters', to: '/admin/newsletters' },
        { label: newsletter?.title || newsletterId },
      ]}
      actions={
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <Link to="/admin/newsletters" search={{ ownerId: '' }} style={{ textDecoration: 'none' }}>
            <Button type="button" leadingVisual={ArrowLeftIcon}>
              All Newsletters
            </Button>
          </Link>
          {newsletter?.status === 'PUBLISHED' && (
            <Link
              to="/newsletters/$newsletterId"
              params={{ newsletterId: newsletter.id }}
              style={{ textDecoration: 'none' }}
            >
              <Button type="button" leadingVisual={LinkExternalIcon}>
                View Public Article
              </Button>
            </Link>
          )}
        </div>
      }
    >
      {success && (
        <AlertBanner variant="success" onDismiss={() => setSuccess(null)}>
          {success}
        </AlertBanner>
      )}

      {loading ? (
        <PrimerSkeletonDetail />
      ) : loadError || !newsletter ? (
        <AlertBanner
          variant="error"
          action={
            <Button size="small" leadingVisual={SyncIcon} onClick={() => void loadNewsletter()}>
              Retry
            </Button>
          }
        >
          {loadError || 'Newsletter not found.'}
        </AlertBanner>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
          <AdminNewsletterComposer
            key={`${newsletter.id}-${newsletter.updatedAt}`}
            mode="edit"
            initialNewsletter={newsletter}
            saving={saving}
            formError={formError}
            onClearError={() => setFormError(null)}
            onCancel={() => void navigate({ to: '/admin/newsletters', search: { ownerId: '' } })}
            onSubmit={handleSave}
          />

          <DangerZoneDeleteDialog
            entityType="newsletter"
            entityName={newsletter.title}
            confirmText={newsletter.slug || newsletter.id}
            cardDescription="Permanently delete this newsletter from the platform."
            consequences={[
              'The newsletter article and its Markdown content will be permanently deleted.',
              'Any existing public links to this article will immediately stop working.',
            ]}
            onConfirmDelete={handleDelete}
          />
        </div>
      )}
    </AdminLayout>
  )
}
