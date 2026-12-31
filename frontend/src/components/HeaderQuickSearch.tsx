import React, { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import { PixelBadge } from '@pxlkit/ui-kit'
import {
  getLeaderboard,
  listPublicEvents,
  listPublicTeams,
  type LeaderboardEntry,
} from '../lib/public-api'
import type { eventmanager, teammanager } from '../lib/client'

interface SearchResults {
  events: eventmanager.EventListItem[]
  racers: LeaderboardEntry[]
  teams: teammanager.TeamListItem[]
}

interface NavigableItem {
  optionId: string
  navigate: () => void
}

export const HeaderQuickSearch: React.FC = () => {
  const navigate = useNavigate()
  const listboxId = useId()
  const [query, setQuery] = useState('')
  const [isOpen, setIsOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [fetchError, setFetchError] = useState(false)
  const [retryCount, setRetryCount] = useState(0)
  const [activeIndex, setActiveIndex] = useState(-1)
  const [results, setResults] = useState<SearchResults>({
    events: [],
    racers: [],
    teams: [],
  })
  const containerRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false)
      }
    }
    const handleGlobalKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false)
        return
      }
      if (
        event.key === '/' &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey
      ) {
        const active = document.activeElement as HTMLElement | null
        const tag = active?.tagName
        if (
          tag === 'INPUT' ||
          tag === 'TEXTAREA' ||
          tag === 'SELECT' ||
          active?.isContentEditable
        ) {
          return
        }
        // Only focus the visible HeaderQuickSearch instance (desktop vs mobile)
        if (inputRef.current && inputRef.current.offsetParent !== null) {
          event.preventDefault()
          inputRef.current.focus()
          setIsOpen(true)
        }
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleGlobalKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleGlobalKeyDown)
    }
  }, [])

  useEffect(() => {
    const trimmed = query.trim()
    if (!isOpen || trimmed.length < 2) {
      setResults({ events: [], racers: [], teams: [] })
      setFetchError(false)
      setLoading(false)
      setActiveIndex(-1)
      return
    }

    let cancelled = false
    const timer = setTimeout(async () => {
      setLoading(true)
      setFetchError(false)
      try {
        const lower = trimmed.toLowerCase()
        const [eventsSettled, lbSettled, teamsSettled] = await Promise.allSettled([
          listPublicEvents(50, 0),
          getLeaderboard({ Search: trimmed, Limit: 5, Offset: 0 }),
          listPublicTeams(trimmed, 5, 0),
        ])

        if (cancelled) return

        const allFailed =
          eventsSettled.status === 'rejected' &&
          lbSettled.status === 'rejected' &&
          teamsSettled.status === 'rejected'

        if (allFailed) {
          setFetchError(true)
          setResults({ events: [], racers: [], teams: [] })
          setActiveIndex(-1)
          return
        }

        const eventsList =
          eventsSettled.status === 'fulfilled' ? eventsSettled.value.events || [] : []
        const matchedEvents = eventsList
          .filter(
            (e) =>
              e.status !== 'DRAFT' &&
              e.status !== 'PENDING_DELETION' &&
              (e.name.toLowerCase().includes(lower) ||
                (e.ownerName ?? '').toLowerCase().includes(lower) ||
                (e.description ?? '').toLowerCase().includes(lower)),
          )
          .slice(0, 4)

        const matchedRacers =
          lbSettled.status === 'fulfilled' ? (lbSettled.value.entries || []).slice(0, 4) : []
        const matchedTeams =
          teamsSettled.status === 'fulfilled' ? (teamsSettled.value.teams || []).slice(0, 4) : []

        setResults({
          events: matchedEvents,
          racers: matchedRacers,
          teams: matchedTeams,
        })
        setActiveIndex(-1)
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }, 220)

    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [query, isOpen, retryCount])

  const trimmed = query.trim()
  const hasAnyResults =
    results.events.length > 0 || results.racers.length > 0 || results.teams.length > 0

  const handleSelect = () => {
    setIsOpen(false)
    setQuery('')
    setActiveIndex(-1)
  }

  const flatItems = useMemo<NavigableItem[]>(() => {
    const items: NavigableItem[] = []
    results.events.forEach((evt) => {
      items.push({
        optionId: `${listboxId}-event-${evt.id}`,
        navigate: () => {
          handleSelect()
          void navigate({ to: '/events/$eventId', params: { eventId: evt.id } })
        },
      })
    })
    results.racers.forEach((racer) => {
      items.push({
        optionId: `${listboxId}-racer-${racer.userId}`,
        navigate: () => {
          handleSelect()
          void navigate({ to: '/$user', params: { user: racer.slug || racer.userId } })
        },
      })
    })
    results.teams.forEach((team) => {
      items.push({
        optionId: `${listboxId}-team-${team.id}`,
        navigate: () => {
          handleSelect()
          void navigate({ to: '/t/$team', params: { team: team.slug || team.id } })
        },
      })
    })
    return items
  }, [results, listboxId, navigate])

  const handleInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      setIsOpen(false)
      setActiveIndex(-1)
      return
    }
    if (!isOpen || flatItems.length === 0) return

    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveIndex((prev) => (prev + 1) % flatItems.length)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveIndex((prev) => (prev <= 0 ? flatItems.length - 1 : prev - 1))
    } else if (event.key === 'Enter' && activeIndex >= 0 && flatItems[activeIndex]) {
      event.preventDefault()
      flatItems[activeIndex].navigate()
    }
  }

  const activeOptionId =
    activeIndex >= 0 && flatItems[activeIndex] ? flatItems[activeIndex].optionId : undefined

  const eventOffset = 0
  const racerOffset = results.events.length
  const teamOffset = results.events.length + results.racers.length

  return (
    <div ref={containerRef} className="relative w-full sm:w-56 md:w-64">
      <div className="relative flex items-center">
        <i className="hn hn-search text-xs text-retro-muted absolute left-2.5 pointer-events-none" aria-hidden="true" />
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-expanded={isOpen}
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-activedescendant={activeOptionId}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setIsOpen(true)
          }}
          onFocus={() => setIsOpen(true)}
          onKeyDown={handleInputKeyDown}
          placeholder="Search events, racers, teams..."
          aria-label="Search events, racers, or teams"
          className="w-full pl-8 pr-7 py-1.5 bg-retro-bg border-2 border-retro-border rounded text-xs text-retro-text placeholder:text-retro-muted font-sans focus:outline-none focus:border-retro-primary transition-colors"
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery('')
              setResults({ events: [], racers: [], teams: [] })
              setFetchError(false)
              setActiveIndex(-1)
              inputRef.current?.focus()
            }}
            aria-label="Clear search"
            className="absolute right-2 text-retro-muted hover:text-retro-text cursor-pointer"
          >
            <i className="hn hn-times text-xs" aria-hidden="true" />
          </button>
        )}
      </div>

      {isOpen && (
        <div
          id={listboxId}
          role="listbox"
          aria-label="Search results"
          className="absolute right-0 left-0 sm:left-auto sm:w-80 mt-2 bg-retro-surface border-2 border-retro-border-strong rounded shadow-xl z-50 max-h-96 overflow-y-auto"
        >
          {trimmed.length < 2 ? (
            <div className="px-3 py-3 text-center font-sans text-xs text-retro-muted">
              Type at least 2 characters to search events, racers, and teams.
            </div>
          ) : loading ? (
            <div className="px-3 py-4 text-center font-pixel text-[11px] text-retro-muted">
              SEARCHING...
            </div>
          ) : fetchError ? (
            <div className="px-3 py-4 text-center space-y-2">
              <div className="font-sans text-xs text-retro-red">
                Search failed. Please check your connection.
              </div>
              <button
                type="button"
                onClick={() => setRetryCount((c) => c + 1)}
                className="font-pixel text-[10px] px-2.5 py-1 rounded border border-retro-border bg-retro-bg text-retro-text hover:border-retro-primary cursor-pointer"
              >
                RETRY
              </button>
            </div>
          ) : !hasAnyResults ? (
            <div className="px-3 py-4 text-center font-sans text-xs text-retro-muted">
              No matches found for &ldquo;{trimmed}&rdquo;.
            </div>
          ) : (
            <div className="divide-y divide-retro-border">
              {results.events.length > 0 && (
                <div className="py-1.5">
                  <div className="px-3 py-1 flex items-center justify-between gap-2">
                    <span className="font-pixel text-[10px] text-retro-primary uppercase tracking-wider">
                      EVENTS
                    </span>
                    <Link
                      to="/events"
                      onClick={handleSelect}
                      className="font-sans text-[11px] text-retro-muted hover:text-retro-primary transition-colors"
                    >
                      View all →
                    </Link>
                  </div>
                  {results.events.map((evt, idx) => {
                    const flatIdx = eventOffset + idx
                    const isActive = activeIndex === flatIdx
                    return (
                      <Link
                        key={evt.id}
                        id={`${listboxId}-event-${evt.id}`}
                        role="option"
                        aria-selected={isActive}
                        to="/events/$eventId"
                        params={{ eventId: evt.id }}
                        onClick={handleSelect}
                        onMouseEnter={() => setActiveIndex(flatIdx)}
                        className={`flex items-center justify-between gap-2 px-3 py-2 transition-colors ${
                          isActive ? 'bg-retro-bg' : 'hover:bg-retro-bg'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="font-sans text-xs font-semibold text-retro-text truncate">
                            {evt.name}
                          </div>
                          {evt.ownerName && (
                            <div className="font-sans text-[11px] text-retro-muted truncate">
                              {evt.ownerName}
                            </div>
                          )}
                        </div>
                        <PixelBadge
                          tone={
                            evt.status === 'ONGOING'
                              ? 'green'
                              : evt.status === 'PENDING'
                                ? 'cyan'
                                : 'neutral'
                          }
                        >
                          {evt.status}
                        </PixelBadge>
                      </Link>
                    )
                  })}
                </div>
              )}

              {results.racers.length > 0 && (
                <div className="py-1.5">
                  <div className="px-3 py-1 flex items-center justify-between gap-2">
                    <span className="font-pixel text-[10px] text-retro-gold uppercase tracking-wider">
                      RACERS
                    </span>
                    <Link
                      to="/leaderboard"
                      onClick={handleSelect}
                      className="font-sans text-[11px] text-retro-muted hover:text-retro-primary transition-colors"
                    >
                      View all →
                    </Link>
                  </div>
                  {results.racers.map((racer, idx) => {
                    const flatIdx = racerOffset + idx
                    const isActive = activeIndex === flatIdx
                    return (
                      <Link
                        key={racer.userId}
                        id={`${listboxId}-racer-${racer.userId}`}
                        role="option"
                        aria-selected={isActive}
                        to="/$user"
                        params={{ user: racer.slug || racer.userId }}
                        onClick={handleSelect}
                        onMouseEnter={() => setActiveIndex(flatIdx)}
                        className={`flex items-center justify-between gap-2 px-3 py-2 transition-colors ${
                          isActive ? 'bg-retro-bg' : 'hover:bg-retro-bg'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <img
                            src={racer.image || '/fallback_avatar.jpg'}
                            alt={racer.name}
                            onError={(e) => {
                              e.currentTarget.src = '/fallback_avatar.jpg'
                            }}
                            className="w-6 h-6 rounded-full object-cover border border-retro-border shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="font-sans text-xs font-semibold text-retro-text truncate">
                              {racer.name}
                            </div>
                            {racer.slug && (
                              <div className="font-sans text-[11px] text-retro-muted truncate">
                                @{racer.slug}
                              </div>
                            )}
                          </div>
                        </div>
                        <PixelBadge tone="purple">
                          {racer.classTier && racer.classTier !== 'PRE_OP' && racer.classTier !== 'OP'
                            ? racer.classTier
                            : 'OPEN'}
                        </PixelBadge>
                      </Link>
                    )
                  })}
                </div>
              )}

              {results.teams.length > 0 && (
                <div className="py-1.5">
                  <div className="px-3 py-1 flex items-center justify-between gap-2">
                    <span className="font-pixel text-[10px] text-retro-secondary uppercase tracking-wider">
                      TEAMS
                    </span>
                    <Link
                      to="/teams"
                      onClick={handleSelect}
                      className="font-sans text-[11px] text-retro-muted hover:text-retro-primary transition-colors"
                    >
                      View all →
                    </Link>
                  </div>
                  {results.teams.map((team, idx) => {
                    const flatIdx = teamOffset + idx
                    const isActive = activeIndex === flatIdx
                    return (
                      <Link
                        key={team.id}
                        id={`${listboxId}-team-${team.id}`}
                        role="option"
                        aria-selected={isActive}
                        to="/t/$team"
                        params={{ team: team.slug || team.id }}
                        onClick={handleSelect}
                        onMouseEnter={() => setActiveIndex(flatIdx)}
                        className={`flex items-center justify-between gap-2 px-3 py-2 transition-colors ${
                          isActive ? 'bg-retro-bg' : 'hover:bg-retro-bg'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="font-sans text-xs font-semibold text-retro-text truncate">
                            {team.name}
                          </div>
                          <div className="font-sans text-[11px] text-retro-muted truncate">
                            @{team.slug}
                          </div>
                        </div>
                        <PixelBadge tone="cyan">TEAM</PixelBadge>
                      </Link>
                    )
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
