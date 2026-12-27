import { createFileRoute } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { Button, CounterLabel, Label, TextInput } from '@primer/react'
import {
  ArchiveIcon,
  PencilIcon,
  PlusIcon,
  StopwatchIcon,
  SyncIcon,
  TrashIcon,
  UndoIcon,
} from '@primer/octicons-react'
import { useAuth } from '../../hooks/useAuth'
import { requireAdminPanel } from '../../lib/auth-guard'
import { AdminLayout } from './-AdminLayout'
import { AlertBanner } from '../../components/AlertBanner'
import { PrimerSkeletonList } from '../../components/LoadingSkeleton'
import { AdminWebPUploadButton } from '../../components/admin/AdminWebPUploadButton'
import {
  createRacecourse,
  deleteRacecourse,
  listRacecourses,
  updateRacecourse,
  type RacecourseView,
} from '../../lib/timetrials-api'

export const Route = createFileRoute('/admin/racecourses')({
  beforeLoad: async ({ location }) => {
    await requireAdminPanel(location)
  },
  component: AdminRacecoursesPage,
})

interface CourseFormState {
  name: string
  slug: string
  location: string
  distanceMeters: string
  trackType: 'Turf' | 'Dirt'
  vrchatWorldUrl: string
  thumbnailUrl: string
  description: string
}

const emptyForm: CourseFormState = {
  name: '',
  slug: '',
  location: '',
  distanceMeters: '2000',
  trackType: 'Turf',
  vrchatWorldUrl: '',
  thumbnailUrl: '',
  description: '',
}

function AdminRacecoursesPage() {
  const { session } = useAuth()
  const isSiteAdmin = session?.user.siteRole === 'SITE_ADMIN'

  const [courses, setCourses] = useState<RacecourseView[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState<CourseFormState>(emptyForm)

  async function loadCourses() {
    setLoading(true)
    setError(null)
    try {
      const res = await listRacecourses({ includeInactive: true })
      setCourses(res.racecourses || [])
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Failed to load racecourses')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadCourses()
  }, [])

  function startCreate() {
    setEditingId(null)
    setForm(emptyForm)
    setShowForm(true)
    setError(null)
    setSuccess(null)
  }

  function startEdit(c: RacecourseView) {
    setEditingId(c.id)
    setForm({
      name: c.name,
      slug: c.slug,
      location: c.location || '',
      distanceMeters: String(c.distanceMeters),
      trackType: c.trackType.toLowerCase() === 'dirt' ? 'Dirt' : 'Turf',
      vrchatWorldUrl: c.vrchatWorldUrl || '',
      thumbnailUrl: c.thumbnailUrl || '',
      description: c.description || '',
    })
    setShowForm(true)
    setError(null)
    setSuccess(null)
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setSuccess(null)

    const dist = Number(form.distanceMeters)
    if (!form.name.trim()) {
      setError('Racecourse name is required.')
      return
    }
    if (!Number.isInteger(dist) || dist <= 0) {
      setError('Distance must be a positive integer in meters.')
      return
    }

    setSaving(true)
    try {
      if (editingId) {
        await updateRacecourse({
          id: editingId,
          name: form.name.trim(),
          slug: form.slug.trim() || undefined,
          location: form.location.trim(),
          distanceMeters: dist,
          trackType: form.trackType,
          vrchatWorldUrl: form.vrchatWorldUrl.trim(),
          thumbnailUrl: form.thumbnailUrl.trim(),
          description: form.description.trim(),
        })
        setSuccess('Racecourse updated.')
      } else {
        await createRacecourse({
          name: form.name.trim(),
          slug: form.slug.trim() || undefined,
          location: form.location.trim(),
          distanceMeters: dist,
          trackType: form.trackType,
          vrchatWorldUrl: form.vrchatWorldUrl.trim() || undefined,
          thumbnailUrl: form.thumbnailUrl.trim() || undefined,
          description: form.description.trim(),
        })
        setSuccess('Racecourse created.')
      }
      setShowForm(false)
      setEditingId(null)
      setForm(emptyForm)
      await loadCourses()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Failed to save racecourse')
    } finally {
      setSaving(false)
    }
  }

  async function handleToggleActive(c: RacecourseView) {
    setError(null)
    setSuccess(null)
    try {
      await updateRacecourse({ id: c.id, isActive: !c.isActive })
      setSuccess(`Racecourse "${c.name}" ${c.isActive ? 'archived' : 'restored'}.`)
      await loadCourses()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Failed to update racecourse status')
    }
  }

  async function handleDelete(c: RacecourseView) {
    if (!window.confirm(`Permanently delete "${c.name}"? This cannot be undone.`)) return
    setError(null)
    setSuccess(null)
    try {
      await deleteRacecourse(c.id)
      setSuccess(`Racecourse "${c.name}" deleted.`)
      await loadCourses()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Failed to delete racecourse')
    }
  }

  return (
    <AdminLayout
      title="Time Trial Racecourses"
      subtitle="Create, edit, and archive racecourses available for time trial submissions and leaderboards."
      breadcrumbs={[{ label: 'Admin', to: '/admin' }, { label: 'Racecourses' }]}
      actions={
        <div style={{ display: 'flex', gap: '8px' }}>
          <Button type="button" leadingVisual={SyncIcon} onClick={() => void loadCourses()} disabled={loading}>
            Refresh
          </Button>
          <Button type="button" variant="primary" leadingVisual={PlusIcon} onClick={startCreate}>
            New Racecourse
          </Button>
        </div>
      }
    >
      {error && <AlertBanner variant="error">{error}</AlertBanner>}
      {success && <AlertBanner variant="success">{success}</AlertBanner>}

      {showForm && (
        <section className="primer-box" style={{ marginBottom: '20px' }}>
          <div className="primer-box-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h2 style={{ margin: 0, fontSize: '14px', fontWeight: 600 }}>
              {editingId ? 'Edit Racecourse' : 'Add New Racecourse'}
            </h2>
            <Button type="button" size="small" onClick={() => setShowForm(false)}>
              Cancel
            </Button>
          </div>
          <form onSubmit={(e) => void handleSubmit(e)} style={{ padding: '16px', display: 'grid', gap: '12px' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>Name *</label>
                <TextInput
                  block
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="e.g. Tokyo Racecourse 2400m"
                  required
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>Slug (optional)</label>
                <TextInput
                  block
                  value={form.slug}
                  onChange={(e) => setForm((f) => ({ ...f, slug: e.target.value }))}
                  placeholder="auto-generated if blank"
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>Location</label>
                <TextInput
                  block
                  value={form.location}
                  onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))}
                  placeholder="e.g. Fuchu, Tokyo"
                />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>Distance (meters) *</label>
                <TextInput
                  block
                  type="number"
                  min={100}
                  step={50}
                  value={form.distanceMeters}
                  onChange={(e) => setForm((f) => ({ ...f, distanceMeters: e.target.value }))}
                  required
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>Track Surface *</label>
                <select
                  value={form.trackType}
                  onChange={(e) => setForm((f) => ({ ...f, trackType: e.target.value as 'Turf' | 'Dirt' }))}
                  style={{
                    width: '100%',
                    height: '32px',
                    padding: '0 8px',
                    borderRadius: '6px',
                    border: '1px solid var(--borderColor-default, #d0d7de)',
                    background: 'var(--bgColor-default, #ffffff)',
                    fontSize: '13px',
                  }}
                >
                  <option value="Turf">Turf</option>
                  <option value="Dirt">Dirt</option>
                </select>
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>VRChat World URL</label>
                <TextInput
                  block
                  type="url"
                  value={form.vrchatWorldUrl}
                  onChange={(e) => setForm((f) => ({ ...f, vrchatWorldUrl: e.target.value }))}
                  placeholder="https://vrchat.com/home/world/..."
                />
              </div>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>Thumbnail URL (optional)</label>
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                <div style={{ flex: '1 1 260px' }}>
                  <TextInput
                    block
                    type="url"
                    value={form.thumbnailUrl}
                    onChange={(e) => setForm((f) => ({ ...f, thumbnailUrl: e.target.value }))}
                    placeholder="https://..."
                  />
                </div>
                <AdminWebPUploadButton
                  purpose="banner"
                  label="Upload Thumbnail"
                  onUploaded={(url) => setForm((f) => ({ ...f, thumbnailUrl: url }))}
                  onError={(msg) => setError(msg)}
                />
              </div>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>Description</label>
              <textarea
                rows={3}
                value={form.description}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                placeholder="Course layout notes, rules, or lap configuration..."
                style={{
                  width: '100%',
                  padding: '8px',
                  borderRadius: '6px',
                  border: '1px solid var(--borderColor-default, #d0d7de)',
                  fontSize: '13px',
                  fontFamily: 'inherit',
                }}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
              <Button type="button" onClick={() => setShowForm(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={saving}>
                {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Create Racecourse'}
              </Button>
            </div>
          </form>
        </section>
      )}

      {loading ? (
        <PrimerSkeletonList count={3} />
      ) : (
        <section className="primer-box">
          <div className="primer-box-header" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <StopwatchIcon size={16} />
            <h2 style={{ margin: 0, fontSize: '14px', fontWeight: 600 }}>Registered Racecourses</h2>
            <CounterLabel>{courses.length}</CounterLabel>
          </div>

          {courses.length === 0 ? (
            <p style={{ margin: 0, padding: '20px 16px', fontSize: '13px', color: 'var(--fgColor-muted, #636c76)' }}>
              No racecourses created yet. Click &ldquo;New Racecourse&rdquo; to add the first track.
            </p>
          ) : (
            <div>
              {courses.map((c, idx) => (
                <div
                  key={c.id}
                  style={{
                    padding: '16px',
                    borderTop: idx === 0 ? 'none' : '1px solid var(--borderColor-muted, #d8dee4)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    gap: '16px',
                    flexWrap: 'wrap',
                    opacity: c.isActive ? 1 : 0.72,
                  }}
                >
                  <div style={{ flex: '1 1 320px', minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 600 }}>{c.name}</h3>
                      <Label variant={c.trackType.toLowerCase() === 'dirt' ? 'attention' : 'success'} size="small">
                        {c.trackType} • {c.distanceMeters}m
                      </Label>
                      {!c.isActive && (
                        <Label variant="secondary" size="small">Archived</Label>
                      )}
                      <span style={{ fontSize: '12px', color: 'var(--fgColor-muted, #636c76)' }}>/{c.slug}</span>
                    </div>
                    {c.description && (
                      <p style={{ margin: '6px 0 0', fontSize: '13px', color: 'var(--fgColor-muted, #636c76)' }}>
                        {c.description}
                      </p>
                    )}
                    <div style={{ marginTop: '8px', fontSize: '12px', display: 'flex', gap: '16px', flexWrap: 'wrap', color: 'var(--fgColor-muted, #636c76)' }}>
                      <span><strong>Verified Runners:</strong> {c.verifiedRunnerCount}</span>
                      <span><strong>Verified Runs:</strong> {c.verifiedRunCount}</span>
                      {c.wrTimeFormatted && (
                        <span><strong>Current WR:</strong> <code>{c.wrTimeFormatted}</code> ({c.wrUserName})</span>
                      )}
                      {c.location && <span><strong>Location:</strong> {c.location}</span>}
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: '8px', flexShrink: 0, flexWrap: 'wrap' }}>
                    <Button type="button" size="small" leadingVisual={PencilIcon} onClick={() => startEdit(c)}>
                      Edit
                    </Button>
                    <Button
                      type="button"
                      size="small"
                      leadingVisual={c.isActive ? ArchiveIcon : UndoIcon}
                      onClick={() => void handleToggleActive(c)}
                    >
                      {c.isActive ? 'Archive' : 'Restore'}
                    </Button>
                    {isSiteAdmin && c.verifiedRunCount === 0 && (
                      <Button
                        type="button"
                        size="small"
                        variant="danger"
                        leadingVisual={TrashIcon}
                        onClick={() => void handleDelete(c)}
                      >
                        Delete
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </AdminLayout>
  )
}
