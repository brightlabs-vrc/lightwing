import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Button,
  CounterLabel,
  IconButton,
  Label,
  Select,
  TextInput,
} from '@primer/react'
import {
  BookIcon,
  LinkExternalIcon,
  PencilIcon,
  PlusIcon,
  SearchIcon,
  SyncIcon,
  TrashIcon,
  XIcon,
} from '@primer/octicons-react'
import { requireAdminPanel } from '../../../lib/auth-guard'
import {
  deleteNewsletter,
  listAdminNewsletters,
  updateNewsletter,
} from '../../../lib/admin-api'
import { formatLocalDateTime } from '../../../lib/datetime'
import { AdminLayout } from '../-AdminLayout'
import { AlertBanner } from '../../../components/AlertBanner'
import { Pagination } from '../../../components/Pagination'
import { UserLink } from '../../../components/UserLink'
import { PrimerSkeletonList } from '../../../components/LoadingSkeleton'
import { DangerZoneDeleteDialog } from '../../../components/DangerZoneDeleteDialog'
import type { teammanager } from '../../../lib/client'

export const Route = createFileRoute('/admin/newsletters/')({
  validateSearch: (search: Record<string, unknown>) => ({
    ownerId: typeof search.ownerId === 'string' ? search.ownerId : '',
  }),
  beforeLoad: async ({ location }) => {
    await requireAdminPanel(location)
  },
  component: AdminNewslettersIndexPage,
})

function AdminNewslettersIndexPage() {
  const { ownerId: searchOwnerId } = Route.useSearch()
  const navigate = useNavigate()

  const [newsletters, setNewsletters] = useState<teammanager.Newsletter[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(15)
  const [searchInput, setSearchInput] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [ownerTypeFilter, setOwnerTypeFilter] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  const [togglingId, setTogglingId] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<teammanager.Newsletter | null>(null)

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim())
    }, 250)
    return () => window.clearTimeout(timer)
  }, [searchInput])

  const fetchNewsletters = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const offset = (page - 1) * pageSize
      const res = await listAdminNewsletters({
        Search: debouncedSearch,
        Status: statusFilter,
        OwnerType: ownerTypeFilter,
        OwnerID: searchOwnerId,
        Limit: pageSize,
        Offset: offset,
      })
      setNewsletters(res.newsletters || [])
      setTotal(res.total || 0)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to load newsletters')
    } finally {
      setLoading(false)
    }
  }, [page, pageSize, debouncedSearch, statusFilter, ownerTypeFilter, searchOwnerId])

  useEffect(() => {
    void fetchNewsletters()
  }, [fetchNewsletters])

  const resolvedOwnerName = useMemo(() => {
    if (!searchOwnerId) return null
    return newsletters.find((nl) => nl.organizationId === searchOwnerId)?.organizationName || null
  }, [searchOwnerId, newsletters])

  async function handleToggleStatus(nl: teammanager.Newsletter) {
    const nextStatus = nl.status === 'PUBLISHED' ? 'DRAFT' : 'PUBLISHED'
    setTogglingId(nl.id)
    setError(null)
    setSuccess(null)
    try {
      await updateNewsletter({
        id: nl.id,
        title: nl.title,
        summary: nl.summary ?? '',
        clearSummary: false,
        thumbnailUrl: nl.thumbnailUrl ?? '',
        clearThumbnail: false,
        content: nl.content,
        status: nextStatus,
      })
      setSuccess(
        nextStatus === 'PUBLISHED'
          ? `Published "${nl.title}".`
          : `Unpublished "${nl.title}" back to draft.`,
      )
      await fetchNewsletters()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Failed to update newsletter status')
    } finally {
      setTogglingId(null)
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return
    await deleteNewsletter(deleteTarget.id)
    setSuccess(`Deleted "${deleteTarget.title}".`)
    setDeleteTarget(null)
    await fetchNewsletters()
  }

  const clearOwnerFilter = () => {
    setPage(1)
    void navigate({ to: '/admin/newsletters', search: { ownerId: '' } })
  }

  return (
    <AdminLayout
      title="Newsletters"
      subtitle="Moderate, publish, edit, and manage community newsletters across all organizations and teams."
      breadcrumbs={[
        { label: 'Admin', to: '/admin' },
        { label: 'Newsletters' },
      ]}
      actions={
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <Button
            type="button"
            leadingVisual={SyncIcon}
            onClick={() => void fetchNewsletters()}
            disabled={loading}
          >
            Refresh
          </Button>
          <Link
            to="/admin/newsletters/new"
            search={{ ownerId: searchOwnerId || '' }}
            style={{ textDecoration: 'none' }}
          >
            <Button type="button" variant="primary" leadingVisual={PlusIcon}>
              New Newsletter
            </Button>
          </Link>
        </div>
      }
    >
      {error && <AlertBanner variant="error" onDismiss={() => setError(null)}>{error}</AlertBanner>}
      {success && <AlertBanner variant="success" onDismiss={() => setSuccess(null)}>{success}</AlertBanner>}

      {searchOwnerId && (
        <AlertBanner
          variant="info"
          action={
            <Button size="small" leadingVisual={XIcon} onClick={clearOwnerFilter}>
              Clear Publisher Filter
            </Button>
          }
        >
          Filtering newsletters for publisher{' '}
          {resolvedOwnerName ? (
            <strong>{resolvedOwnerName}</strong>
          ) : (
            <code>{searchOwnerId}</code>
          )}
          .
        </AlertBanner>
      )}

      <section className="primer-box">
        <div
          className="primer-box-header"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <BookIcon size={16} />
            <h2 style={{ margin: 0, fontSize: '14px', fontWeight: 600 }}>All Newsletters</h2>
            <CounterLabel>{total}</CounterLabel>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <Select
              size="small"
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value)
                setPage(1)
              }}
            >
              <Select.Option value="">All statuses</Select.Option>
              <Select.Option value="PUBLISHED">Published</Select.Option>
              <Select.Option value="DRAFT">Draft</Select.Option>
            </Select>

            <Select
              size="small"
              aria-label="Filter by publisher type"
              value={ownerTypeFilter}
              onChange={(e) => {
                setOwnerTypeFilter(e.target.value)
                setPage(1)
              }}
            >
              <Select.Option value="">All publishers</Select.Option>
              <Select.Option value="ORGANIZATION">Organizations</Select.Option>
              <Select.Option value="TEAM">Teams</Select.Option>
            </Select>

            <div style={{ minWidth: '240px' }}>
              <TextInput
                size="small"
                block
                leadingVisual={SearchIcon}
                placeholder="Search title, publisher, author..."
                value={searchInput}
                onChange={(e) => {
                  setSearchInput(e.target.value)
                  setPage(1)
                }}
              />
            </div>
          </div>
        </div>

        {loading ? (
          <PrimerSkeletonList count={5} />
        ) : newsletters.length > 0 ? (
          <>
            <div role="list" aria-label="Newsletters Management List">
              {newsletters.map((nl, idx) => {
                const isTeam = nl.ownerType === 'TEAM'
                const isPublished = nl.status === 'PUBLISHED'
                return (
                  <div
                    key={nl.id}
                    role="listitem"
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      justifyContent: 'space-between',
                      gap: '16px',
                      flexWrap: 'wrap',
                      padding: '14px 16px',
                      borderTop: idx === 0 ? 'none' : '1px solid var(--borderColor-muted, #d8dee4)',
                    }}
                  >
                    {/* Main content column */}
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', minWidth: 0, flex: '1 1 360px' }}>
                      {nl.thumbnailUrl && (
                        <img
                          src={nl.thumbnailUrl}
                          alt=""
                          style={{
                            width: '56px',
                            height: '40px',
                            borderRadius: '6px',
                            objectFit: 'cover',
                            border: '1px solid var(--borderColor-default, #d0d7de)',
                            flexShrink: 0,
                            marginTop: '2px',
                          }}
                          onError={(e) => {
                            e.currentTarget.style.display = 'none'
                          }}
                        />
                      )}

                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                          <Link
                            to="/admin/newsletters/$newsletterId"
                            params={{ newsletterId: nl.id }}
                            style={{
                              fontWeight: 600,
                              fontSize: '14px',
                              color: 'var(--fgColor-default, #1f2328)',
                              textDecoration: 'none',
                              lineHeight: 1.35,
                            }}
                          >
                            {nl.title}
                          </Link>

                          {isPublished && (
                            <Link
                              to="/newsletters/$newsletterId"
                              params={{ newsletterId: nl.id }}
                              title="View public article"
                              style={{ color: 'var(--fgColor-accent, #0969da)', display: 'inline-flex', alignItems: 'center' }}
                            >
                              <LinkExternalIcon size={13} />
                            </Link>
                          )}

                          <Label variant={isPublished ? 'success' : 'attention'} size="small">
                            {nl.status}
                          </Label>

                          {nl.editedAt && (
                            <Label variant="secondary" size="small">
                              Edited
                            </Label>
                          )}
                        </div>

                        {nl.summary && (
                          <div
                            style={{
                              fontSize: '12px',
                              color: 'var(--fgColor-muted, #636c76)',
                              marginTop: '4px',
                              lineHeight: 1.45,
                              display: '-webkit-box',
                              WebkitLineClamp: 2,
                              WebkitBoxOrient: 'vertical',
                              overflow: 'hidden',
                            }}
                          >
                            {nl.summary}
                          </div>
                        )}

                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '8px',
                            flexWrap: 'wrap',
                            marginTop: '6px',
                            fontSize: '12px',
                            color: 'var(--fgColor-muted, #636c76)',
                          }}
                        >
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                            <Label variant={isTeam ? 'accent' : 'sponsors'} size="small">
                              {isTeam ? 'TEAM' : 'ORG'}
                            </Label>
                            {isTeam ? (
                              <Link
                                to="/admin/teams/$teamId"
                                params={{ teamId: nl.organizationId }}
                                style={{ fontWeight: 600, color: 'var(--fgColor-accent, #0969da)', textDecoration: 'none' }}
                              >
                                {nl.organizationName}
                              </Link>
                            ) : (
                              <Link
                                to="/admin/organizations/$orgId"
                                params={{ orgId: nl.organizationId }}
                                style={{ fontWeight: 600, color: 'var(--fgColor-accent, #0969da)', textDecoration: 'none' }}
                              >
                                {nl.organizationName}
                              </Link>
                            )}
                          </span>

                          <span aria-hidden="true">•</span>

                          <span>
                            By{' '}
                            <UserLink
                              userId={nl.authorId}
                              name={nl.authorName}
                              slug={nl.authorSlug}
                              siteRole={nl.authorSiteRole}
                              admin
                              style={{ fontWeight: 500, color: 'var(--fgColor-default, #1f2328)' }}
                            />
                          </span>

                          <span aria-hidden="true">•</span>

                          <span>{formatLocalDateTime(nl.publishedAt || nl.updatedAt)}</span>

                          {nl.editedAt && (
                            <>
                              <span aria-hidden="true">•</span>
                              <span>
                                Edited {formatLocalDateTime(nl.editedAt)}
                                {nl.editedByName ? ` by ${nl.editedByName}` : ''}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Actions column */}
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        flexShrink: 0,
                        flexWrap: 'wrap',
                      }}
                    >
                      <Button
                        size="small"
                        disabled={togglingId === nl.id}
                        onClick={() => void handleToggleStatus(nl)}
                      >
                        {togglingId === nl.id
                          ? '...'
                          : isPublished
                            ? 'Unpublish'
                            : 'Publish'}
                      </Button>
                      <Link
                        to="/admin/newsletters/$newsletterId"
                        params={{ newsletterId: nl.id }}
                        style={{ textDecoration: 'none' }}
                      >
                        <Button size="small" leadingVisual={PencilIcon}>
                          Edit
                        </Button>
                      </Link>
                      <IconButton
                        aria-label={`Delete ${nl.title}`}
                        icon={TrashIcon}
                        size="small"
                        variant="danger"
                        onClick={() => setDeleteTarget(nl)}
                      />
                    </div>
                  </div>
                )
              })}
            </div>

            <Pagination
              page={page}
              pageSize={pageSize}
              total={total}
              onPageChange={setPage}
              onPageSizeChange={(next) => {
                setPageSize(next)
                setPage(1)
              }}
            />
          </>
        ) : (
          <div style={{ padding: '40px 16px', textAlign: 'center', color: 'var(--fgColor-muted, #636c76)' }}>
            No newsletters matched the current filters.
          </div>
        )}
      </section>

      {deleteTarget && (
        <DangerZoneDeleteDialog
          entityType="newsletter"
          entityName={deleteTarget.title}
          confirmText={deleteTarget.slug || deleteTarget.id}
          consequences={[
            'The newsletter article and its Markdown content will be permanently deleted.',
            'Any existing public links to this article will immediately stop working.',
          ]}
          isOpen
          onClose={() => setDeleteTarget(null)}
          onConfirmDelete={handleConfirmDelete}
        />
      )}
    </AdminLayout>
  )
}
