import { Link } from '@tanstack/react-router'
import React from 'react'
import { StaffIcon, isSiteStaffRole } from './StaffBadge'

interface UserLinkProps {
  userId: string
  name: string
  slug?: string | null
  siteRole?: string | null
  admin?: boolean
  className?: string
  style?: React.CSSProperties
  clickable?: boolean
}

export const UserLink: React.FC<UserLinkProps> = ({
  userId,
  name,
  slug,
  siteRole,
  admin = false,
  className = '',
  style,
  clickable = true,
}) => {
  const isStaff = isSiteStaffRole(siteRole)

  if (clickable && (userId || slug)) {
    if (admin) {
      return (
        <span className="inline-flex items-center gap-1 min-w-0">
          <Link
            to="/admin/users/$userId"
            params={{ userId }}
            className={`text-blue-600 hover:underline font-bold ${className}`}
            style={style}
          >
            {name}
          </Link>
          {isStaff && <StaffIcon size={13} />}
        </span>
      )
    }

    // Always resolve to slug path /:user if slug exists, otherwise fallback to /:user with userId
    const targetSlug = slug || userId
    return (
      <span className="inline-flex items-center gap-1 min-w-0">
        <Link
          to="/$user"
          params={{ user: targetSlug }}
          className={`text-retro-primary hover:underline font-bold ${className}`}
          style={style}
        >
          {name}
        </Link>
        {isStaff && <StaffIcon size={13} />}
      </span>
    )
  }

  return (
    <span className={`inline-flex items-center gap-1 min-w-0 text-slate-800 font-semibold ${className}`} style={style}>
      <span className="truncate">{name}</span>
      {isStaff && <StaffIcon size={13} />}
    </span>
  )
}
