import React, { useEffect, useState } from 'react'

export interface OrgAvatarProps {
  name: string
  logo?: string | null
  size?: 'sm' | 'md' | 'lg'
  className?: string
}

const SIZE_CLASSES: Record<NonNullable<OrgAvatarProps['size']>, string> = {
  sm: 'w-5 h-5 text-[9px]',
  md: 'w-7 h-7 text-[10px]',
  lg: 'w-10 h-10 text-xs',
}

function getOrgInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase()
  }
  return name.slice(0, 2).toUpperCase() || 'OR'
}

export const OrgAvatar: React.FC<OrgAvatarProps> = ({
  name,
  logo,
  size = 'md',
  className = '',
}) => {
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    setFailed(false)
  }, [logo])

  const cleanLogo = logo?.trim()
  const sizeCls = SIZE_CLASSES[size]

  if (cleanLogo && !failed) {
    return (
      <img
        src={cleanLogo}
        alt={name}
        onError={() => setFailed(true)}
        className={`${sizeCls} rounded border border-retro-border-strong/60 bg-retro-bg object-cover shrink-0 ${className}`}
      />
    )
  }

  return (
    <div
      aria-hidden="true"
      className={`${sizeCls} rounded border border-retro-border-strong/60 bg-retro-primary/15 text-retro-primary font-pixel font-bold flex items-center justify-center shrink-0 select-none ${className}`}
    >
      {getOrgInitials(name)}
    </div>
  )
}
