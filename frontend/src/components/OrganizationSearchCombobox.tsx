import React, { useEffect, useId, useRef, useState } from 'react'
import { getAdminOrganization, listAdminOrganizations } from '../lib/admin-api'
import type { teammanager } from '../lib/client'

export interface OrganizationSearchComboboxProps {
  value: string
  onChange: (organizationId: string, org: teammanager.AdminOrganizationItem | null) => void
  placeholder?: string
  variant?: 'primer' | 'pixel'
}

export const OrganizationSearchCombobox: React.FC<OrganizationSearchComboboxProps> = ({
  value,
  onChange,
  placeholder = 'Search organization by name or slug...',
  variant = 'primer',
}) => {
  const listboxId = useId()
  const [searchTerm, setSearchTerm] = useState('')
  const [results, setResults] = useState<teammanager.AdminOrganizationItem[]>([])
  const [loading, setLoading] = useState(false)
  const [searchError, setSearchError] = useState<string | null>(null)
  const [isOpen, setIsOpen] = useState(false)
  const [highlightedIndex, setHighlightedIndex] = useState(-1)
  const [selectionLocked, setSelectionLocked] = useState(Boolean(value))
  const containerRef = useRef<HTMLDivElement>(null)
  const requestSeqRef = useRef(0)
  const selectedIdRef = useRef<string>(value)
  const clearedByEditRef = useRef(false)

  const isPixel = variant === 'pixel'

  // Fetch selected organization details if value is provided
  useEffect(() => {
    if (value) {
      if (selectedIdRef.current === value && selectionLocked) {
        return
      }
      let cancelled = false
      selectedIdRef.current = value
      setSelectionLocked(true)
      getAdminOrganization(value)
        .then((org) => {
          if (!cancelled && org) {
            setSearchTerm(`${org.name} (${org.slug})`)
          }
        })
        .catch(() => {
          listAdminOrganizations(value)
            .then((res) => {
              if (cancelled) return
              const found = res.organizations.find((o) => o.id === value)
              if (found) {
                setSearchTerm(`${found.name} (${found.slug})`)
              }
            })
            .catch(() => {
              // ignore
            })
        })
      return () => {
        cancelled = true
      }
    } else {
      selectedIdRef.current = ''
      setSelectionLocked(false)
      if (clearedByEditRef.current) {
        clearedByEditRef.current = false
      } else {
        setSearchTerm('')
      }
    }
  }, [value])

  useEffect(() => {
    setHighlightedIndex(-1)
  }, [results])

  // Debounced search with sequence race guard
  useEffect(() => {
    if (!isOpen || !searchTerm.trim() || selectionLocked) {
      setResults([])
      setSearchError(null)
      setLoading(false)
      return
    }

    const delayDebounceFn = setTimeout(() => {
      const seq = ++requestSeqRef.current
      setLoading(true)
      setSearchError(null)
      listAdminOrganizations(searchTerm.trim(), 10, 0)
        .then((res) => {
          if (seq !== requestSeqRef.current) return
          setResults(res.organizations || [])
        })
        .catch((cause) => {
          if (seq !== requestSeqRef.current) return
          setResults([])
          setSearchError(cause instanceof Error ? cause.message : 'Unable to search organizations')
        })
        .finally(() => {
          if (seq === requestSeqRef.current) {
            setLoading(false)
          }
        })
    }, 250)

    return () => clearTimeout(delayDebounceFn)
  }, [searchTerm, isOpen, selectionLocked])

  // Handle click outside to close dropdown
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const handleSelect = (org: teammanager.AdminOrganizationItem) => {
    selectedIdRef.current = org.id
    setSelectionLocked(true)
    setSearchTerm(`${org.name} (${org.slug})`)
    setIsOpen(false)
    setHighlightedIndex(-1)
    onChange(org.id, org)
  }

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value
    setSearchTerm(val)
    setSelectionLocked(false)
    setIsOpen(true)
    if (value || !val) {
      clearedByEditRef.current = Boolean(val)
      selectedIdRef.current = ''
      onChange('', null)
    }
  }

  const handleClear = () => {
    clearedByEditRef.current = false
    selectedIdRef.current = ''
    setSelectionLocked(false)
    setSearchTerm('')
    setResults([])
    setSearchError(null)
    setIsOpen(false)
    setHighlightedIndex(-1)
    onChange('', null)
  }

  const showDropdown =
    isOpen && ((Boolean(searchTerm.trim()) && !selectionLocked) || results.length > 0 || loading || Boolean(searchError))

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isOpen) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        setIsOpen(true)
      }
      return
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setHighlightedIndex((prev) => (results.length > 0 ? (prev + 1) % results.length : -1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setHighlightedIndex((prev) => (results.length > 0 ? (prev - 1 + results.length) % results.length : -1))
    } else if (e.key === 'Enter') {
      if (highlightedIndex >= 0 && highlightedIndex < results.length) {
        e.preventDefault()
        handleSelect(results[highlightedIndex])
      }
    } else if (e.key === 'Escape') {
      e.preventDefault()
      setIsOpen(false)
    }
  }

  const activeDescendant =
    showDropdown && highlightedIndex >= 0 && highlightedIndex < results.length
      ? `${listboxId}-option-${highlightedIndex}`
      : undefined

  return (
    <div ref={containerRef} className={isPixel ? 'relative w-full' : undefined} style={isPixel ? undefined : { position: 'relative', width: '100%' }}>
      <div className={isPixel ? 'relative w-full' : undefined} style={isPixel ? undefined : { position: 'relative', width: '100%' }}>
        <input
          type="text"
          role="combobox"
          aria-expanded={showDropdown}
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-activedescendant={activeDescendant}
          value={searchTerm}
          onChange={handleInputChange}
          onKeyDown={handleKeyDown}
          onFocus={() => setIsOpen(true)}
          placeholder={placeholder}
          className={
            isPixel
              ? 'w-full px-3 py-1.5 pr-8 bg-retro-bg border-2 border-retro-border rounded text-sm text-retro-text font-sans focus:outline-none focus:border-retro-primary'
              : undefined
          }
          style={
            isPixel
              ? undefined
              : {
                  padding: '5px 28px 5px 12px',
                  border: '1px solid var(--borderColor-default, #d0d7de)',
                  borderRadius: '6px',
                  width: '100%',
                  fontSize: '13px',
                  lineHeight: '20px',
                  backgroundColor: 'var(--bgColor-default, #ffffff)',
                  color: 'var(--fgColor-default, #1f2328)',
                }
          }
        />
        {searchTerm && (
          <button
            type="button"
            aria-label="Clear selection"
            onClick={handleClear}
            className={
              isPixel
                ? 'absolute right-2 top-1/2 -translate-y-1/2 text-retro-muted hover:text-retro-text text-xs px-1 cursor-pointer bg-transparent border-0'
                : undefined
            }
            style={
              isPixel
                ? undefined
                : {
                    position: 'absolute',
                    right: '8px',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    border: 'none',
                    background: 'transparent',
                    cursor: 'pointer',
                    color: 'var(--fgColor-muted, #636c76)',
                    fontSize: '12px',
                    padding: '2px',
                  }
            }
          >
            ✕
          </button>
        )}
      </div>

      {showDropdown && (
        <div
          id={listboxId}
          role="listbox"
          className={
            isPixel
              ? 'absolute top-full left-0 right-0 mt-1 z-[9999] max-h-56 overflow-y-auto rounded bg-retro-surface border-2 border-retro-border-strong shadow-lg font-sans'
              : undefined
          }
          style={
            isPixel
              ? undefined
              : {
                  position: 'absolute',
                  top: '100%',
                  left: 0,
                  right: 0,
                  backgroundColor: 'var(--bgColor-default, #ffffff)',
                  border: '1px solid var(--borderColor-default, #d0d7de)',
                  borderRadius: '6px',
                  marginTop: '4px',
                  zIndex: 9999,
                  maxHeight: '220px',
                  overflowY: 'auto',
                  boxShadow: '0 8px 24px rgba(140, 149, 159, 0.2)',
                }
          }
        >
          {loading && (
            <div
              className={isPixel ? 'px-3 py-2 text-xs text-retro-muted' : undefined}
              style={isPixel ? undefined : { padding: '8px 12px', color: 'var(--fgColor-muted, #636c76)', fontSize: '12px' }}
            >
              Searching organizations...
            </div>
          )}

          {!loading && searchError && (
            <div
              role="alert"
              className={isPixel ? 'px-3 py-2 text-xs text-retro-pink font-semibold' : undefined}
              style={isPixel ? undefined : { padding: '8px 12px', color: 'var(--fgColor-danger, #d1242f)', fontSize: '12px' }}
            >
              {searchError}
            </div>
          )}

          {!loading && !searchError && results.length === 0 && (
            <div
              className={isPixel ? 'px-3 py-2 text-xs text-retro-muted' : undefined}
              style={isPixel ? undefined : { padding: '8px 12px', color: 'var(--fgColor-muted, #636c76)', fontSize: '12px' }}
            >
              No matches found
            </div>
          )}

          {!loading &&
            results.map((org, idx) => {
              const isHighlighted = highlightedIndex === idx
              return (
                <div
                  key={org.id}
                  id={`${listboxId}-option-${idx}`}
                  role="option"
                  aria-selected={isHighlighted}
                  onMouseDown={(e) => {
                    e.preventDefault()
                  }}
                  onClick={() => handleSelect(org)}
                  onMouseEnter={() => setHighlightedIndex(idx)}
                  className={
                    isPixel
                      ? `px-3 py-2 cursor-pointer border-b border-retro-border last:border-b-0 text-sm transition-colors ${
                          isHighlighted ? 'bg-retro-bg text-retro-primary' : 'text-retro-text hover:bg-retro-bg/70'
                        }`
                      : undefined
                  }
                  style={
                    isPixel
                      ? undefined
                      : {
                          padding: '8px 12px',
                          cursor: 'pointer',
                          borderBottom: '1px solid var(--borderColor-muted, #d8dee4)',
                          fontSize: '13px',
                          backgroundColor: isHighlighted ? 'var(--bgColor-muted, #f6f8fa)' : 'transparent',
                        }
                  }
                >
                  <div
                    className={isPixel ? 'font-bold text-retro-text' : undefined}
                    style={isPixel ? undefined : { fontWeight: 600, color: 'var(--fgColor-default, #1f2328)' }}
                  >
                    {org.name}
                  </div>
                  <div
                    className={isPixel ? 'text-[11px] text-retro-muted' : undefined}
                    style={isPixel ? undefined : { fontSize: '11px', color: 'var(--fgColor-muted, #636c76)' }}
                  >
                    @{org.slug}
                  </div>
                </div>
              )
            })}
        </div>
      )}
    </div>
  )
}
