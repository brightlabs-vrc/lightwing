import { useState, useRef, useEffect } from 'react'
import { Link } from '@tanstack/react-router'
import { useToast } from '@pxlkit/ui-kit'
import { StaffIcon, isSiteStaffRole } from './StaffBadge'

export interface UserHeaderDropdownProps {
  session: {
    user: {
      id: string
      name: string
      slug?: string | null
      image?: string | null
      vrchatUsername?: string | null
      classTier?: string | null
      siteRole?: string | null
      teams?: Array<{
        organizationId: string
        name: string
        slug: string
        role?: string
      }>
    }
  }
  signOutUser: (redirectUrl?: string) => Promise<void>
}

function formatClassTierLabel(classTier?: string | null): string {
  if (!classTier || classTier === 'PRE_OP' || classTier === 'OP') {
    return 'Open Class'
  }
  return `${classTier} Class`
}

export function UserHeaderDropdown({ session, signOutUser }: UserHeaderDropdownProps) {
  const { toast } = useToast()
  const [isOpen, setIsOpen] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const dropdownRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)

  const displayName = session.user.vrchatUsername || session.user.name
  const avatarUrl = session.user.image || '/fallback_avatar.jpg'
  const userSlug = session.user.slug || session.user.id
  const classTierLabel = formatClassTierLabel(session.user.classTier)
  const isSiteAdmin = isSiteStaffRole(session.user.siteRole)
  const isStaffRole = (role?: string | null) => {
    const normalized = (role || '').trim().toLowerCase()
    return (
      normalized === 'administrator' ||
      normalized === 'organizationadministrator' ||
      normalized === 'organization_administrator' ||
      normalized === 'org_admin' ||
      normalized === 'orgadmin' ||
      normalized === 'owner' ||
      normalized === 'admin' ||
      normalized === 'eventadmin' ||
      normalized === 'event_admin' ||
      normalized === 'eventadministrator'
    )
  }
  const preferredAdminOrg = session.user.teams?.find((t) => isStaffRole(t.role)) ?? null

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false)
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && isOpen) {
        setIsOpen(false)
        triggerRef.current?.focus()
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOpen])

  const handleSignOut = async () => {
    if (signingOut) return
    setSigningOut(true)
    try {
      await signOutUser('/auth')
      setIsOpen(false)
    } catch (err) {
      toast({
        tone: 'red',
        title: err instanceof Error ? err.message : 'Failed to sign out. Please try again.',
      })
    } finally {
      setSigningOut(false)
    }
  }

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={isOpen}
        aria-haspopup="menu"
        onClick={() => setIsOpen((prev) => !prev)}
        className="flex items-center gap-2 pl-1 pr-2.5 py-1 border-2 border-retro-border hover:border-retro-primary rounded transition-colors bg-retro-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-retro-primary cursor-pointer"
        title={`${displayName} — ${classTierLabel}`}
      >
        <img
          src={avatarUrl}
          alt={displayName}
          onError={(e) => {
            e.currentTarget.src = '/fallback_avatar.jpg'
          }}
          className="w-8 h-8 rounded-full object-cover border border-retro-border shrink-0"
        />
        <div className="hidden sm:flex flex-col items-start text-left leading-tight max-w-[140px]">
          <span className="font-sans text-xs font-bold text-retro-text inline-flex items-center gap-1 max-w-full">
            <span className="truncate">{displayName}</span>
            {isSiteAdmin && <StaffIcon size={13} />}
          </span>
          <span className="font-pixel text-[10px] text-retro-muted truncate w-full">
            {classTierLabel}
          </span>
        </div>
        <span className="text-[9px] text-retro-muted ml-0.5" aria-hidden="true">
          {isOpen ? '▲' : '▼'}
        </span>
      </button>

      {isOpen && (
        <div
          role="menu"
          aria-label="Account menu"
          className="absolute right-0 mt-2 w-56 bg-retro-surface border-2 border-retro-border-strong rounded shadow-lg z-50 py-1 font-pixel text-xs"
        >
          <div className="px-3 py-2 border-b border-retro-border">
            <div className="flex items-center gap-1.5">
              <span className="text-retro-text font-bold truncate">{displayName}</span>
              {isSiteAdmin && <StaffIcon size={13} />}
            </div>
            <div className="text-[10px] text-retro-muted mt-0.5">{classTierLabel}</div>
          </div>

          <Link
            role="menuitem"
            to="/$user"
            params={{ user: userSlug }}
            onClick={() => setIsOpen(false)}
            className="block px-3 py-2 text-retro-text hover:bg-retro-bg hover:text-retro-primary transition-colors"
          >
            MY PROFILE
          </Link>
          <Link
            role="menuitem"
            to="/profile"
            onClick={() => setIsOpen(false)}
            className="block px-3 py-2 text-retro-text hover:bg-retro-bg hover:text-retro-primary transition-colors"
          >
            EDIT PROFILE
          </Link>

          <div className="border-t border-retro-border my-1" />

          {preferredAdminOrg && (
            <Link
              role="menuitem"
              to="/teams/manage/$id"
              params={{ id: preferredAdminOrg.organizationId }}
              onClick={() => setIsOpen(false)}
              className="block px-3 py-2 text-retro-primary hover:bg-retro-bg transition-colors"
            >
              <div>ORG / TEAM CONSOLE</div>
              <div className="font-sans text-[10px] text-retro-muted truncate mt-0.5">
                {preferredAdminOrg.name}
              </div>
            </Link>
          )}
          <Link
            role="menuitem"
            to="/teams/new"
            onClick={() => setIsOpen(false)}
            className="block px-3 py-2 text-retro-text hover:bg-retro-bg hover:text-retro-primary transition-colors"
          >
            + REGISTER TEAM / ORG
          </Link>
          {isSiteAdmin && (
            <Link
              role="menuitem"
              to="/admin"
              onClick={() => setIsOpen(false)}
              className="block px-3 py-2 text-retro-gold hover:bg-retro-bg transition-colors"
            >
              SITE ADMIN PANEL
            </Link>
          )}

          <button
            role="menuitem"
            type="button"
            disabled={signingOut}
            onClick={() => {
              void handleSignOut()
            }}
            className="w-full text-left px-3 py-2 text-retro-red hover:bg-retro-bg transition-colors border-t border-retro-border mt-1 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {signingOut ? 'SIGNING OUT...' : 'SIGN OUT'}
          </button>
        </div>
      )}
    </div>
  )
}
