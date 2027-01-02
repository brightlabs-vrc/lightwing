import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Button,
  Dialog,
  FormControl,
  Label,
  Select,
  TextInput,
} from '@primer/react'
import {
  ArrowLeftIcon,
  CheckIcon,
  CodeIcon,
  ColumnsIcon,
  EyeIcon,
  ImageIcon,
  LinkIcon,
  ListOrderedIcon,
  ListUnorderedIcon,
  PencilIcon,
  QuoteIcon,
} from '@primer/octicons-react'
import CodeMirror, { type ReactCodeMirrorRef } from '@uiw/react-codemirror'
import { markdown, markdownLanguage } from '@codemirror/lang-markdown'
import { languages } from '@codemirror/language-data'
import { EditorView } from '@codemirror/view'
import { formatLocalDateTime } from '../../lib/datetime'
import { isExpiringDiscordUrl } from '../../lib/image-urls'
import { AlertBanner } from '../AlertBanner'
import { MarkdownView } from '../MarkdownView'
import { AdminWebPUploadButton } from './AdminWebPUploadButton'
import { DiscordLinkWarningDialog } from './DiscordLinkWarningDialog'
import type { teammanager } from '../../lib/client'

export interface PublisherOption {
  id: string
  name: string
  ownerType: 'ORGANIZATION' | 'TEAM'
}

export interface AdminNewsletterFormValues {
  organizationId: string
  title: string
  summary: string
  thumbnailUrl: string
  content: string
  status: 'DRAFT' | 'PUBLISHED'
}

export interface AdminNewsletterComposerProps {
  mode: 'create' | 'edit'
  initialNewsletter?: teammanager.Newsletter | null
  defaultPublisherId?: string
  publisherOptions?: PublisherOption[]
  loadingPublishers?: boolean
  authorName?: string
  saving: boolean
  formError: string | null
  onClearError?: () => void
  onCancel: () => void
  onSubmit: (values: AdminNewsletterFormValues) => Promise<void> | void
}

type EditorViewMode = 'write' | 'split' | 'preview'

const primerEditorTheme = EditorView.theme({
  '&': {
    backgroundColor: 'var(--bgColor-default, #ffffff)',
    color: 'var(--fgColor-default, #1f2328)',
    fontSize: '13.5px',
    fontFamily:
      'ui-monospace, SFMono-Regular, SF Mono, Menlo, Consolas, Liberation Mono, monospace',
  },
  '.cm-content': {
    caretColor: 'var(--fgColor-accent, #0969da)',
    padding: '14px 16px',
    minHeight: '420px',
    lineHeight: '1.6',
  },
  '.cm-gutters': {
    backgroundColor: 'var(--bgColor-muted, #f6f8fa)',
    color: 'var(--fgColor-muted, #636c76)',
    borderRight: '1px solid var(--borderColor-muted, #d8dee4)',
    paddingRight: '4px',
  },
  '.cm-activeLine': {
    backgroundColor: 'rgba(9, 105, 218, 0.05)',
  },
  '.cm-activeLineGutter': {
    backgroundColor: 'rgba(9, 105, 218, 0.08)',
  },
  '&.cm-focused': {
    outline: 'none',
  },
})

export function AdminNewsletterComposer({
  mode,
  initialNewsletter,
  defaultPublisherId = '',
  publisherOptions = [],
  loadingPublishers = false,
  authorName = 'Site Administrator',
  saving,
  formError,
  onClearError,
  onCancel,
  onSubmit,
}: AdminNewsletterComposerProps) {
  const cmRef = useRef<ReactCodeMirrorRef>(null)

  const [selectedPublisherId, setSelectedPublisherId] = useState(
    initialNewsletter?.organizationId || defaultPublisherId,
  )
  const [title, setTitle] = useState(initialNewsletter?.title ?? '')
  const [summary, setSummary] = useState(initialNewsletter?.summary ?? '')
  const [thumbnailUrl, setThumbnailUrl] = useState(initialNewsletter?.thumbnailUrl ?? '')
  const [content, setContent] = useState(initialNewsletter?.content ?? '')
  const [thumbBroken, setThumbBroken] = useState(false)
  const [localError, setLocalError] = useState<string | null>(null)

  const [viewMode, setViewMode] = useState<EditorViewMode>(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 1024) return 'write'
    return 'split'
  })

  // Inline insert bar for link / image
  const [insertKind, setInsertKind] = useState<'link' | 'image' | null>(null)
  const [insertLabel, setInsertLabel] = useState('')
  const [insertUrl, setInsertUrl] = useState('')

  // Discord CDN link guard + discard unsaved changes modal
  const [pendingDiscordSubmit, setPendingDiscordSubmit] = useState<'DRAFT' | 'PUBLISHED' | null>(null)
  const [showDiscardDialog, setShowDiscardDialog] = useState(false)

  useEffect(() => {
    if (mode === 'create' && !selectedPublisherId && publisherOptions.length > 0) {
      if (defaultPublisherId && publisherOptions.some((o) => o.id === defaultPublisherId)) {
        setSelectedPublisherId(defaultPublisherId)
      } else {
        setSelectedPublisherId(publisherOptions[0].id)
      }
    }
  }, [mode, selectedPublisherId, defaultPublisherId, publisherOptions])

  useEffect(() => {
    setThumbBroken(false)
  }, [thumbnailUrl])

  const initialSnapshot = useMemo(
    () => ({
      organizationId: initialNewsletter?.organizationId || defaultPublisherId,
      title: initialNewsletter?.title ?? '',
      summary: initialNewsletter?.summary ?? '',
      thumbnailUrl: initialNewsletter?.thumbnailUrl ?? '',
      content: initialNewsletter?.content ?? '',
    }),
    [initialNewsletter, defaultPublisherId],
  )

  const isDirty = useMemo(() => {
    return (
      title !== initialSnapshot.title ||
      summary !== initialSnapshot.summary ||
      thumbnailUrl !== initialSnapshot.thumbnailUrl ||
      content !== initialSnapshot.content ||
      (mode === 'create' &&
        selectedPublisherId !== initialSnapshot.organizationId &&
        Boolean(initialSnapshot.organizationId))
    )
  }, [title, summary, thumbnailUrl, content, selectedPublisherId, initialSnapshot, mode])

  const orgOptions = useMemo(
    () => publisherOptions.filter((o) => o.ownerType === 'ORGANIZATION'),
    [publisherOptions],
  )
  const teamOptions = useMemo(
    () => publisherOptions.filter((o) => o.ownerType === 'TEAM'),
    [publisherOptions],
  )

  const selectedPublisher = useMemo(() => {
    if (initialNewsletter) {
      return {
        id: initialNewsletter.organizationId,
        name: initialNewsletter.organizationName,
        ownerType: (initialNewsletter.ownerType === 'TEAM' ? 'TEAM' : 'ORGANIZATION') as
          | 'ORGANIZATION'
          | 'TEAM',
      }
    }
    return publisherOptions.find((o) => o.id === selectedPublisherId) || null
  }, [initialNewsletter, publisherOptions, selectedPublisherId])

  const wordCount = useMemo(() => {
    const trimmed = content.trim()
    if (!trimmed) return 0
    return trimmed.split(/\s+/).length
  }, [content])

  const extensions = useMemo(
    () => [
      markdown({ base: markdownLanguage, codeLanguages: languages }),
      EditorView.lineWrapping,
      primerEditorTheme,
    ],
    [],
  )

  const wrapSelection = useCallback(
    (before: string, after: string, fallback = 'text') => {
      if (viewMode === 'preview') setViewMode('write')
      const view = cmRef.current?.view
      if (!view) {
        setContent((prev) => `${prev}${before}${fallback}${after}`)
        return
      }
      const sel = view.state.selection.main
      const selected = view.state.doc.sliceString(sel.from, sel.to) || fallback
      const inserted = `${before}${selected}${after}`
      view.dispatch({
        changes: { from: sel.from, to: sel.to, insert: inserted },
        selection: {
          anchor: sel.from + before.length,
          head: sel.from + before.length + selected.length,
        },
      })
      view.focus()
    },
    [viewMode],
  )

  const prefixLines = useCallback(
    (prefix: string) => {
      if (viewMode === 'preview') setViewMode('write')
      const view = cmRef.current?.view
      if (!view) {
        setContent((prev) => `${prev}\n${prefix}`)
        return
      }
      const sel = view.state.selection.main
      const lineFrom = view.state.doc.lineAt(sel.from)
      const lineTo = view.state.doc.lineAt(sel.to)
      const block = view.state.doc.sliceString(lineFrom.from, lineTo.to)
      const updated = block
        .split('\n')
        .map((line) => `${prefix}${line}`)
        .join('\n')
      view.dispatch({
        changes: { from: lineFrom.from, to: lineTo.to, insert: updated },
      })
      view.focus()
    },
    [viewMode],
  )

  const insertSnippet = useCallback(
    (snippet: string) => {
      if (viewMode === 'preview') setViewMode('write')
      const view = cmRef.current?.view
      if (!view) {
        setContent((prev) => `${prev}${snippet}`)
        return
      }
      const sel = view.state.selection.main
      view.dispatch({
        changes: { from: sel.from, to: sel.to, insert: snippet },
        selection: { anchor: sel.from + snippet.length },
      })
      view.focus()
    },
    [viewMode],
  )

  const commitInsertBar = () => {
    const url = insertUrl.trim()
    if (!url) return
    const label = insertLabel.trim() || (insertKind === 'image' ? 'Image' : url)
    const snippet = insertKind === 'image' ? `![${label}](${url})` : `[${label}](${url})`
    insertSnippet(snippet)
    setInsertKind(null)
    setInsertLabel('')
    setInsertUrl('')
  }

  const executeSubmit = async (targetStatus: 'DRAFT' | 'PUBLISHED', skipDiscordCheck = false) => {
    setLocalError(null)
    onClearError?.()

    const trimmedTitle = title.trim()
    if (!trimmedTitle) {
      setLocalError('Newsletter title is required.')
      return
    }
    if (mode === 'create' && !selectedPublisherId) {
      setLocalError('Please select a publishing organization or team.')
      return
    }
    if (!skipDiscordCheck && thumbnailUrl.trim() && isExpiringDiscordUrl(thumbnailUrl.trim())) {
      setPendingDiscordSubmit(targetStatus)
      return
    }

    await onSubmit({
      organizationId: selectedPublisherId,
      title: trimmedTitle,
      summary: summary.trim(),
      thumbnailUrl: thumbnailUrl.trim(),
      content,
      status: targetStatus,
    })
  }

  const requestCancel = () => {
    if (isDirty && !saving) {
      setShowDiscardDialog(true)
      return
    }
    onCancel()
  }

  const displayedError = localError || formError
  const isCurrentlyPublished = initialNewsletter?.status === 'PUBLISHED'

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {displayedError && (
        <AlertBanner
          variant="error"
          onDismiss={() => {
            setLocalError(null)
            onClearError?.()
          }}
        >
          {displayedError}
        </AlertBanner>
      )}

      {/* Section 1: Newsletter Details & Live Cover Preview */}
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
            <h2 style={{ margin: 0, fontSize: '14px', fontWeight: 600 }}>Newsletter Details</h2>
            {initialNewsletter && (
              <Label variant={isCurrentlyPublished ? 'success' : 'attention'} size="small">
                {initialNewsletter.status}
              </Label>
            )}
          </div>
          {initialNewsletter && (
            <div style={{ fontSize: '12px', color: 'var(--fgColor-muted, #636c76)', display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
              <span>
                Publisher: <strong>{initialNewsletter.organizationName}</strong>
              </span>
              <span>
                Author: <strong>{initialNewsletter.authorName}</strong> (preserved)
              </span>
              {initialNewsletter.editedAt && (
                <span>
                  Last edited {formatLocalDateTime(initialNewsletter.editedAt)}
                  {initialNewsletter.editedByName ? ` by ${initialNewsletter.editedByName}` : ''}
                </span>
              )}
            </div>
          )}
        </div>

        <div
          style={{
            padding: '16px',
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
            gap: '20px',
            alignItems: 'start',
          }}
        >
          {/* Left Form Fields */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', gridColumn: 'span 1' }}>
            {mode === 'create' && (
              <FormControl required>
                <FormControl.Label>Publisher (Organization or Approved Team)</FormControl.Label>
                <Select
                  block
                  value={selectedPublisherId}
                  onChange={(e) => setSelectedPublisherId(e.target.value)}
                  disabled={loadingPublishers || saving}
                >
                  <Select.Option value="">
                    {loadingPublishers ? 'Loading publishers...' : 'Select an organization or team'}
                  </Select.Option>
                  {orgOptions.length > 0 && (
                    <Select.OptGroup label="Organizations">
                      {orgOptions.map((opt) => (
                        <Select.Option key={opt.id} value={opt.id}>
                          {opt.name}
                        </Select.Option>
                      ))}
                    </Select.OptGroup>
                  )}
                  {teamOptions.length > 0 && (
                    <Select.OptGroup label="Approved Teams">
                      {teamOptions.map((opt) => (
                        <Select.Option key={opt.id} value={opt.id}>
                          {opt.name}
                        </Select.Option>
                      ))}
                    </Select.OptGroup>
                  )}
                </Select>
              </FormControl>
            )}

            <FormControl required>
              <FormControl.Label>Title</FormControl.Label>
              <TextInput
                block
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Season 4 Grand Prix Schedule & Rule Updates"
                maxLength={200}
                disabled={saving}
              />
              <FormControl.Caption>{title.length} / 200 characters</FormControl.Caption>
            </FormControl>

            <FormControl>
              <FormControl.Label>Summary / Excerpt</FormControl.Label>
              <TextInput
                block
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                placeholder="Short teaser shown on newsletter cards and link previews..."
                maxLength={320}
                disabled={saving}
              />
              <FormControl.Caption>{summary.length} / 320 characters (optional)</FormControl.Caption>
            </FormControl>

            <FormControl>
              <FormControl.Label>Cover Thumbnail URL</FormControl.Label>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                <div style={{ flex: '1 1 220px' }}>
                  <TextInput
                    block
                    value={thumbnailUrl}
                    onChange={(e) => setThumbnailUrl(e.target.value)}
                    placeholder="https://example.com/banner.png"
                    disabled={saving}
                  />
                </div>
                <AdminWebPUploadButton
                  purpose="banner"
                  label="Upload Cover"
                  disabled={saving}
                  onUploaded={(url) => setThumbnailUrl(url)}
                  onError={(msg) => setLocalError(msg)}
                />
                {thumbnailUrl && (
                  <Button
                    type="button"
                    size="small"
                    disabled={saving}
                    onClick={() => setThumbnailUrl('')}
                  >
                    Clear
                  </Button>
                )}
              </div>
            </FormControl>
          </div>

          {/* Right Live Cover Preview */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--fgColor-muted, #636c76)' }}>
              Cover Banner Preview
            </div>
            <div
              style={{
                borderRadius: '6px',
                border: '1px solid var(--borderColor-default, #d0d7de)',
                backgroundColor: 'var(--bgColor-muted, #f6f8fa)',
                minHeight: '190px',
                maxHeight: '240px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                overflow: 'hidden',
                position: 'relative',
              }}
            >
              {thumbnailUrl.trim() && !thumbBroken ? (
                <img
                  src={thumbnailUrl.trim()}
                  alt="Newsletter cover preview"
                  style={{ width: '100%', height: '220px', objectFit: 'cover', display: 'block' }}
                  onError={() => setThumbBroken(true)}
                />
              ) : (
                <div
                  style={{
                    padding: '24px',
                    textAlign: 'center',
                    fontSize: '12px',
                    color: thumbBroken
                      ? 'var(--fgColor-danger, #cf222e)'
                      : 'var(--fgColor-muted, #636c76)',
                  }}
                >
                  {thumbBroken
                    ? 'Could not load cover image from this URL. Check the link or upload a WebP image.'
                    : 'Paste a Cover Thumbnail URL or click Upload Cover to preview the banner.'}
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Section 2: Rich Markdown Composer & Live Article Preview */}
      <section className="primer-box" style={{ overflow: 'hidden' }}>
        <div
          className="primer-box-header"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '10px',
            flexWrap: 'wrap',
          }}
        >
          {/* Formatting Toolbar */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap' }}>
            <Button
              type="button"
              size="small"
              variant="invisible"
              disabled={viewMode === 'preview'}
              onClick={() => prefixLines('# ')}
              title="Heading 1"
            >
              H1
            </Button>
            <Button
              type="button"
              size="small"
              variant="invisible"
              disabled={viewMode === 'preview'}
              onClick={() => prefixLines('## ')}
              title="Heading 2"
            >
              H2
            </Button>
            <Button
              type="button"
              size="small"
              variant="invisible"
              disabled={viewMode === 'preview'}
              onClick={() => prefixLines('### ')}
              title="Heading 3"
            >
              H3
            </Button>
            <span style={{ width: '1px', height: '18px', backgroundColor: 'var(--borderColor-default, #d0d7de)', margin: '0 2px' }} />
            <Button
              type="button"
              size="small"
              variant="invisible"
              disabled={viewMode === 'preview'}
              onClick={() => wrapSelection('**', '**', 'bold text')}
              title="Bold"
            >
              <strong>B</strong>
            </Button>
            <Button
              type="button"
              size="small"
              variant="invisible"
              disabled={viewMode === 'preview'}
              onClick={() => wrapSelection('*', '*', 'italic text')}
              title="Italic"
            >
              <em>I</em>
            </Button>
            <Button
              type="button"
              size="small"
              variant="invisible"
              disabled={viewMode === 'preview'}
              onClick={() => wrapSelection('~~', '~~', 'strikethrough')}
              title="Strikethrough"
            >
              <s>S</s>
            </Button>
            <span style={{ width: '1px', height: '18px', backgroundColor: 'var(--borderColor-default, #d0d7de)', margin: '0 2px' }} />
            <Button
              type="button"
              size="small"
              variant="invisible"
              leadingVisual={ListUnorderedIcon}
              disabled={viewMode === 'preview'}
              onClick={() => prefixLines('- ')}
              title="Bullet list"
              aria-label="Bullet list"
            />
            <Button
              type="button"
              size="small"
              variant="invisible"
              leadingVisual={ListOrderedIcon}
              disabled={viewMode === 'preview'}
              onClick={() => prefixLines('1. ')}
              title="Numbered list"
              aria-label="Numbered list"
            />
            <Button
              type="button"
              size="small"
              variant="invisible"
              leadingVisual={QuoteIcon}
              disabled={viewMode === 'preview'}
              onClick={() => prefixLines('> ')}
              title="Blockquote"
              aria-label="Blockquote"
            />
            <Button
              type="button"
              size="small"
              variant="invisible"
              leadingVisual={CodeIcon}
              disabled={viewMode === 'preview'}
              onClick={() => wrapSelection('`', '`', 'code')}
              title="Inline code"
              aria-label="Inline code"
            />
            <Button
              type="button"
              size="small"
              variant="invisible"
              leadingVisual={LinkIcon}
              disabled={viewMode === 'preview'}
              onClick={() => {
                setInsertKind(insertKind === 'link' ? null : 'link')
                setInsertLabel('')
                setInsertUrl('')
              }}
              title="Insert link"
              aria-label="Insert link"
            />
            <Button
              type="button"
              size="small"
              variant="invisible"
              leadingVisual={ImageIcon}
              disabled={viewMode === 'preview'}
              onClick={() => {
                setInsertKind(insertKind === 'image' ? null : 'image')
                setInsertLabel('')
                setInsertUrl('')
              }}
              title="Insert image"
              aria-label="Insert image"
            />
            <Button
              type="button"
              size="small"
              variant="invisible"
              disabled={viewMode === 'preview'}
              onClick={() => insertSnippet('\n\n---\n\n')}
              title="Horizontal rule"
            >
              HR
            </Button>
          </div>

          {/* Mode Switcher + Word Count */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '12px', color: 'var(--fgColor-muted, #636c76)' }}>
              {wordCount} {wordCount === 1 ? 'word' : 'words'}
            </span>
            <div
              role="group"
              aria-label="Editor view mode"
              style={{
                display: 'inline-flex',
                border: '1px solid var(--borderColor-default, #d0d7de)',
                borderRadius: '6px',
                overflow: 'hidden',
                backgroundColor: 'var(--bgColor-default, #ffffff)',
              }}
            >
              <Button
                type="button"
                size="small"
                variant={viewMode === 'write' ? 'primary' : 'invisible'}
                leadingVisual={PencilIcon}
                onClick={() => setViewMode('write')}
                style={{ borderRadius: 0 }}
              >
                Write
              </Button>
              <Button
                type="button"
                size="small"
                variant={viewMode === 'split' ? 'primary' : 'invisible'}
                leadingVisual={ColumnsIcon}
                onClick={() => setViewMode('split')}
                style={{ borderRadius: 0 }}
              >
                Split
              </Button>
              <Button
                type="button"
                size="small"
                variant={viewMode === 'preview' ? 'primary' : 'invisible'}
                leadingVisual={EyeIcon}
                onClick={() => setViewMode('preview')}
                style={{ borderRadius: 0 }}
              >
                Preview
              </Button>
            </div>
          </div>
        </div>

        {/* Optional Inline Link / Image Insert Bar */}
        {insertKind && (
          <div
            style={{
              padding: '10px 14px',
              backgroundColor: 'var(--bgColor-muted, #f6f8fa)',
              borderBottom: '1px solid var(--borderColor-default, #d0d7de)',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              flexWrap: 'wrap',
            }}
          >
            <span style={{ fontSize: '12px', fontWeight: 600 }}>
              {insertKind === 'image' ? 'Insert Image:' : 'Insert Link:'}
            </span>
            <TextInput
              size="small"
              placeholder={insertKind === 'image' ? 'Alt text (optional)' : 'Link label'}
              value={insertLabel}
              onChange={(e) => setInsertLabel(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  commitInsertBar()
                } else if (e.key === 'Escape') {
                  setInsertKind(null)
                }
              }}
            />
            <div style={{ flex: '1 1 220px' }}>
              <TextInput
                size="small"
                block
                placeholder={insertKind === 'image' ? 'https://example.com/photo.png' : 'https://example.com'}
                value={insertUrl}
                onChange={(e) => setInsertUrl(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    commitInsertBar()
                  } else if (e.key === 'Escape') {
                    setInsertKind(null)
                  }
                }}
              />
            </div>
            {insertKind === 'image' && (
              <AdminWebPUploadButton
                purpose="banner"
                label="Upload"
                onUploaded={(url) => setInsertUrl(url)}
                onError={(msg) => setLocalError(msg)}
              />
            )}
            <Button type="button" size="small" variant="primary" onClick={commitInsertBar} disabled={!insertUrl.trim()}>
              Insert
            </Button>
            <Button type="button" size="small" onClick={() => setInsertKind(null)}>
              Cancel
            </Button>
          </div>
        )}

        {/* Editor / Split / Live Article Preview Panes */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: viewMode === 'split' ? 'repeat(auto-fit, minmax(360px, 1fr))' : '1fr',
          }}
        >
          {(viewMode === 'write' || viewMode === 'split') && (
            <div
              style={{
                borderRight:
                  viewMode === 'split' ? '1px solid var(--borderColor-default, #d0d7de)' : 'none',
                maxHeight: '620px',
                overflowY: 'auto',
              }}
            >
              <CodeMirror
                ref={cmRef}
                value={content}
                onChange={(val) => setContent(val)}
                extensions={extensions}
                placeholder="Write your newsletter in GitHub-Flavored Markdown..."
                basicSetup={{
                  lineNumbers: true,
                  foldGutter: false,
                  highlightActiveLine: true,
                }}
              />
            </div>
          )}

          {(viewMode === 'preview' || viewMode === 'split') && (
            <div
              style={{
                padding: '20px 24px',
                backgroundColor: 'var(--bgColor-default, #ffffff)',
                maxHeight: '620px',
                overflowY: 'auto',
              }}
            >
              {/* Simulated Article Header */}
              <div style={{ marginBottom: '16px', paddingBottom: '16px', borderBottom: '1px solid var(--borderColor-muted, #d8dee4)' }}>
                {thumbnailUrl.trim() && !thumbBroken && (
                  <img
                    src={thumbnailUrl.trim()}
                    alt=""
                    style={{
                      width: '100%',
                      maxHeight: '220px',
                      objectFit: 'cover',
                      borderRadius: '6px',
                      border: '1px solid var(--borderColor-default, #d0d7de)',
                      marginBottom: '14px',
                      display: 'block',
                    }}
                  />
                )}
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '8px' }}>
                  {selectedPublisher && (
                    <>
                      <Label variant={selectedPublisher.ownerType === 'TEAM' ? 'accent' : 'sponsors'} size="small">
                        {selectedPublisher.ownerType === 'TEAM' ? 'TEAM' : 'ORG'}
                      </Label>
                      <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--fgColor-default, #1f2328)' }}>
                        {selectedPublisher.name}
                      </span>
                    </>
                  )}
                  <Label variant={isCurrentlyPublished ? 'success' : 'attention'} size="small">
                    {isCurrentlyPublished ? 'PUBLISHED' : 'DRAFT PREVIEW'}
                  </Label>
                </div>

                <h1 style={{ margin: '0 0 6px 0', fontSize: '22px', fontWeight: 700, lineHeight: 1.25 }}>
                  {title.trim() || 'Untitled Newsletter'}
                </h1>

                {summary.trim() && (
                  <p style={{ margin: '0 0 10px 0', fontSize: '14px', color: 'var(--fgColor-muted, #636c76)', lineHeight: 1.5 }}>
                    {summary.trim()}
                  </p>
                )}

                <div style={{ fontSize: '12px', color: 'var(--fgColor-muted, #636c76)' }}>
                  By <strong>{initialNewsletter?.authorName || authorName}</strong>
                  {initialNewsletter?.publishedAt
                    ? ` • Published ${formatLocalDateTime(initialNewsletter.publishedAt)}`
                    : ' • Live preview'}
                </div>
              </div>

              {content.trim() ? (
                <MarkdownView content={content} />
              ) : (
                <p style={{ margin: 0, fontSize: '13px', fontStyle: 'italic', color: 'var(--fgColor-muted, #636c76)' }}>
                  Start writing Markdown on the left to see your formatted newsletter preview here.
                </p>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Bottom Action Bar */}
      <div
        className="primer-box"
        style={{
          padding: '12px 16px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px',
          flexWrap: 'wrap',
          position: 'sticky',
          bottom: '12px',
          zIndex: 10,
          boxShadow: '0 4px 16px rgba(31, 35, 40, 0.08)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <Button type="button" leadingVisual={ArrowLeftIcon} onClick={requestCancel} disabled={saving}>
            Back to Newsletters
          </Button>
          {isDirty && (
            <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--fgColor-attention, #9a6700)' }}>
              • Unsaved changes
            </span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <Button
            type="button"
            disabled={saving}
            onClick={() => void executeSubmit('DRAFT')}
          >
            {saving
              ? 'Saving...'
              : isCurrentlyPublished
                ? 'Unpublish & Save Draft'
                : 'Save as Draft'}
          </Button>
          <Button
            type="button"
            variant="primary"
            leadingVisual={CheckIcon}
            disabled={saving}
            onClick={() => void executeSubmit('PUBLISHED')}
          >
            {saving
              ? 'Saving...'
              : isCurrentlyPublished
                ? 'Save Changes'
                : 'Publish Newsletter'}
          </Button>
        </div>
      </div>

      {/* Discord Expiring URL Warning */}
      <DiscordLinkWarningDialog
        open={pendingDiscordSubmit !== null}
        url={thumbnailUrl}
        assetLabel="cover thumbnail"
        onCancel={() => setPendingDiscordSubmit(null)}
        onProceed={() => {
          const target = pendingDiscordSubmit
          setPendingDiscordSubmit(null)
          if (target) void executeSubmit(target, true)
        }}
      />

      {/* Discard Unsaved Changes Confirmation */}
      {showDiscardDialog && (
        <Dialog
          title="Discard unsaved changes?"
          onClose={() => setShowDiscardDialog(false)}
          footerButtons={[
            {
              buttonType: 'default',
              content: 'Keep Editing',
              onClick: () => setShowDiscardDialog(false),
            },
            {
              buttonType: 'danger',
              content: 'Discard & Leave',
              onClick: () => {
                setShowDiscardDialog(false)
                onCancel()
              },
            },
          ]}
        >
          <p style={{ margin: 0, fontSize: '13px', color: 'var(--fgColor-muted, #636c76)' }}>
            You have unsaved edits to this newsletter. Leaving now will discard your changes.
          </p>
        </Dialog>
      )}
    </div>
  )
}
