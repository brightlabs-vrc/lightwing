import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Button,
  CounterLabel,
  Dialog,
  FormControl,
  IconButton,
  Label,
  Select,
  Textarea,
  TextInput,
} from '@primer/react'
import {
  BookIcon,
  EyeIcon,
  LinkExternalIcon,
  PencilIcon,
  PlusIcon,
  SearchIcon,
  SyncIcon,
  TrashIcon,
  XIcon,
} from '@primer/octicons-react'
import { requireAdminPanel } from '../../lib/auth-guard'
import {
  createNewsletter,
  deleteNewsletter,
  listAdminNewsletters,
  listAdminOrganizations,
  listAdminTeams,
  updateNewsletter,
} from '../../lib/admin-api'
import { formatLocalDateTime } from '../../lib/datetime'
import { AdminLayout } from './-AdminLayout'
import { AlertBanner } from '../../components/AlertBanner'
import { Pagination } from '../../components/Pagination'
import { UserLink } from '../../components/UserLink'
import { PrimerSkeletonList } from '../../components/LoadingSkeleton'
import { DangerZoneDeleteDialog } from '../../components/DangerZoneDeleteDialog'
import { MarkdownView } from '../../components/MarkdownView'
import { AdminWebPUploadButton } from '../../components/admin/AdminWebPUploadButton'
import type { teammanager } from '../../lib/client'

export const Route = createFileRoute('/admin/newsletters')({
  validateSearch: (search: Record<string, unknown>) => ({
    ownerId: typeof search.ownerId === 'string' ? search.ownerId : '',
  }),
  beforeLoad: async ({ location }) => {
    await requireAdminPanel(location)
  },
  component: AdminNewslettersPage,
})

interface PublisherOption {
  id: string
  name: string
  ownerType: 'ORGANIZATION' | 'TEAM'
}

function AdminNewslettersPage() {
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

  // Editor modal (Create or Edit)
  const [isEditorOpen, setIsEditorOpen] = useState(false)
  const [editingTarget, setEditingTarget] = useState<teammanager.Newsletter | null>(null)
  const [publisherOptions, setPublisherOptions] = useState<PublisherOption[]>([])
  const [loadingPublishers, setLoadingPublishers] = useState(false)
  const [selectedPublisherId, setSelectedPublisherId] = useState('')
  const [title, setTitle] = useState('')
  const [summary, setSummary] = useState('')
  const [thumbnailUrl, setThumbnailUrl] = useState('')
  const [status, setStatus] = useState<'DRAFT' | 'PUBLISHED'>('DRAFT')
  const [content, setContent] = useState('')
  const [previewMode, setPreviewMode] = useState(false)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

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

  async function loadPublisherOptions() {
    setLoadingPublishers(true)
    try {
      const [orgsRes, teamsRes] = await Promise.all([
        listAdminOrganizations('', 100, 0).catch(() => ({ organizations: [], total: 0 })),
        listAdminTeams('', 100, 0).catch(() => ({ teams: [], total: 0 })),
      ])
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
      if (!selectedPublisherId) {
        if (searchOwnerId && opts.some((o) => o.id === searchOwnerId)) {
          setSelectedPublisherId(searchOwnerId)
        } else if (opts.length > 0) {
          setSelectedPublisherId(opts[0].id)
        }
      }
    } finally {
      setLoadingPublishers(false)
    }
  }

  const resolvedOwnerName = useMemo(() => {
    if (!searchOwnerId) return null
    const fromNewsletters = newsletters.find((nl) => nl.organizationId === searchOwnerId)?.organizationName
    if (fromNewsletters) return fromNewsletters
    const fromOptions = publisherOptions.find((opt) => opt.id === searchOwnerId)?.name
    return fromOptions || null
  }, [searchOwnerId, newsletters, publisherOptions])

  function openCreateDialog() {
    setEditingTarget(null)
    setSelectedPublisherId(searchOwnerId || '')
    setTitle('')
    setSummary('')
    setThumbnailUrl('')
    setStatus('DRAFT')
    setContent('')
    setPreviewMode(false)
    setFormError(null)
    setIsEditorOpen(true)
    void loadPublisherOptions()
  }

  function openEditDialog(nl: teammanager.Newsletter) {
    setEditingTarget(nl)
    setSelectedPublisherId(nl.organizationId)
    setTitle(nl.title)
    setSummary(nl.summary ?? '')
    setThumbnailUrl(nl.thumbnailUrl ?? '')
    setStatus(nl.status === 'PUBLISHED' ? 'PUBLISHED' : 'DRAFT')
    setContent(nl.content)
    setPreviewMode(false)
    setFormError(null)
    setIsEditorOpen(true)
  }

  async function handleSaveEditor(evt: React.FormEvent) {
    evt.preventDefault()
    const trimmedTitle = title.trim()
    if (!trimmedTitle) {
      setFormError('Newsletter title is required.')
      return
    }
    if (!editingTarget && !selectedPublisherId) {
      setFormError('Please select a publishing organization or team.')
      return
    }

    setSaving(true)
    setFormError(null)
    setError(null)
    setSuccess(null)
    try {
      if (editingTarget) {
        await updateNewsletter({
          id: editingTarget.id,
          title: trimmedTitle,
          summary: summary.trim(),
          clearSummary: !summary.trim(),
          thumbnailUrl: thumbnailUrl.trim(),
          clearThumbnail: !thumbnailUrl.trim(),
          content,
          status,
        })
        setSuccess(`Updated "${trimmedTitle}".`)
      } else {
        await createNewsletter({
          organizationId: selectedPublisherId,
          title: trimmedTitle,
          summary: summary.trim(),
          thumbnailUrl: thumbnailUrl.trim(),
          content,
          status,
        })
        setSuccess(`Created "${trimmedTitle}".`)
      }
      setIsEditorOpen(false)
      await fetchNewsletters()
    } catch (cause) {
      setFormError(cause instanceof Error ? cause.message : 'Failed to save newsletter')
    } finally {
      setSaving(false)
    }
  }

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
          <Button
            type="button"
            variant="primary"
            leadingVisual={PlusIcon}
            onClick={openCreateDialog}
          >
            New Newsletter
          </Button>
        </div>
      }
    >
      {error && <AlertBanner variant="error">{error}</AlertBanner>}
      {success && <AlertBanner variant="success">{success}</AlertBanner>}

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
                        {/* Title + Status & Edited labels */}
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            onClick={() => openEditDialog(nl)}
                            style={{
                              background: 'none',
                              border: 'none',
                              padding: 0,
                              margin: 0,
                              fontWeight: 600,
                              fontSize: '14px',
                              color: 'var(--fgColor-default, #1f2328)',
                              textAlign: 'left',
                              cursor: 'pointer',
                              lineHeight: 1.35,
                            }}
                          >
                            {nl.title}
                          </button>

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

                        {/* Summary */}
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

                        {/* Compact metadata line */}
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

                    {/* Actions column — always visible without horizontal scroll */}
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
                      <Button
                        size="small"
                        leadingVisual={PencilIcon}
                        onClick={() => openEditDialog(nl)}
                      >
                        Edit
                      </Button>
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

      {isEditorOpen && (
        <Dialog
          title={editingTarget ? `Edit Newsletter — ${editingTarget.organizationName}` : 'New Newsletter'}
          width="xlarge"
          onClose={() => setIsEditorOpen(false)}
          footerButtons={[
            {
              buttonType: 'default',
              content: 'Cancel',
              onClick: () => setIsEditorOpen(false),
              disabled: saving,
            },
            {
              buttonType: 'primary',
              content: saving ? 'Saving...' : editingTarget ? 'Save Changes' : 'Create Newsletter',
              onClick: (e) => void handleSaveEditor(e),
              disabled: saving,
            },
          ]}
        >
          <form onSubmit={(e) => void handleSaveEditor(e)} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            {formError && <AlertBanner variant="error">{formError}</AlertBanner>}

            {!editingTarget && (
              <FormControl required>
                <FormControl.Label>Publisher (Organization or Approved Team)</FormControl.Label>
                <Select
                  block
                  value={selectedPublisherId}
                  onChange={(e) => setSelectedPublisherId(e.target.value)}
                  disabled={loadingPublishers}
                >
                  <Select.Option value="">
                    {loadingPublishers ? 'Loading publishers...' : 'Select an organization or team'}
                  </Select.Option>
                  {publisherOptions.map((opt) => (
                    <Select.Option key={opt.id} value={opt.id}>
                      [{opt.ownerType === 'TEAM' ? 'TEAM' : 'ORG'}] {opt.name}
                    </Select.Option>
                  ))}
                </Select>
              </FormControl>
            )}

            {editingTarget && (
              <div style={{ fontSize: '12px', color: 'var(--fgColor-muted, #636c76)', display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
                <span>
                  Original Author: <strong>{editingTarget.authorName}</strong> (preserved on edit)
                </span>
                {editingTarget.editedAt && (
                  <span>
                    Last Edited: {formatLocalDateTime(editingTarget.editedAt)}
                    {editingTarget.editedByName ? ` by ${editingTarget.editedByName}` : ''}
                  </span>
                )}
              </div>
            )}

            <FormControl required>
              <FormControl.Label>Title</FormControl.Label>
              <TextInput
                block
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Newsletter title"
                maxLength={200}
              />
            </FormControl>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', alignItems: 'start' }}>
              <FormControl>
                <FormControl.Label>Thumbnail URL</FormControl.Label>
                <TextInput
                  block
                  value={thumbnailUrl}
                  onChange={(e) => setThumbnailUrl(e.target.value)}
                  placeholder="https://example.com/banner.png"
                />
                <AdminWebPUploadButton
                  purpose="banner"
                  label="Upload Thumbnail"
                  disabled={saving}
                  onUploaded={setThumbnailUrl}
                  onError={setFormError}
                />
                {thumbnailUrl && (
                  <div style={{ marginTop: '8px' }}>
                    <img
                      src={thumbnailUrl}
                      alt="Newsletter thumbnail preview"
                      style={{
                        maxHeight: '110px',
                        maxWidth: '100%',
                        borderRadius: '6px',
                        border: '1px solid var(--borderColor-muted, #d8dee4)',
                        objectFit: 'cover',
                      }}
                    />
                  </div>
                )}
              </FormControl>

              <FormControl>
                <FormControl.Label>Status</FormControl.Label>
                <Select
                  block
                  value={status}
                  onChange={(e) => setStatus(e.target.value === 'PUBLISHED' ? 'PUBLISHED' : 'DRAFT')}
                >
                  <Select.Option value="DRAFT">Draft</Select.Option>
                  <Select.Option value="PUBLISHED">Published</Select.Option>
                </Select>
              </FormControl>
            </div>

            <FormControl>
              <FormControl.Label>Summary / Excerpt</FormControl.Label>
              <TextInput
                block
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                placeholder="Short summary shown on newsletter cards..."
                maxLength={320}
              />
            </FormControl>

            <div>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: '6px',
                }}
              >
                <span style={{ fontSize: '14px', fontWeight: 600 }}>Content (Markdown)</span>
                <Button
                  type="button"
                  size="small"
                  leadingVisual={previewMode ? PencilIcon : EyeIcon}
                  onClick={() => setPreviewMode((prev) => !prev)}
                >
                  {previewMode ? 'Edit Markdown' : 'Preview'}
                </Button>
              </div>

              {previewMode ? (
                <div
                  style={{
                    minHeight: '220px',
                    maxHeight: '380px',
                    overflowY: 'auto',
                    padding: '14px',
                    borderRadius: '6px',
                    border: '1px solid var(--borderColor-default, #d0d7de)',
                    backgroundColor: 'var(--bgColor-muted, #f6f8fa)',
                  }}
                >
                  <MarkdownView content={content} fallbackText="Nothing to preview yet." />
                </div>
              ) : (
                <Textarea
                  block
                  rows={10}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="Write newsletter content in Markdown..."
                />
              )}
            </div>
          </form>
        </Dialog>
      )}

      {deleteTarget && (
        <DangerZoneDeleteDialog
          isOpen={Boolean(deleteTarget)}
          onClose={() => setDeleteTarget(null)}
          entityType="newsletter"
          entityName={deleteTarget.title}
          confirmText={deleteTarget.slug || deleteTarget.id}
          consequences={[
            `Permanently removes "${deleteTarget.title}" from ${deleteTarget.organizationName}.`,
            'Removes the article from the public newsletter feed and breaks any existing links to it.',
          ]}
          onConfirmDelete={handleConfirmDelete}
        />
      )}
    </AdminLayout>
  )
}
