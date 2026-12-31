import React from 'react'
import { Link } from '@tanstack/react-router'
import { PixelButton } from '@pxlkit/ui-kit'

export type LeaderboardSection = 'overview' | 'individual' | 'teams' | 'time-trials'

export interface LeaderboardSubNavProps {
  active: LeaderboardSection
  year?: number
}

export const LeaderboardSubNav: React.FC<LeaderboardSubNavProps> = ({ active, year }) => {
  const yearSearch = year !== undefined ? { year } : undefined

  return (
    <nav
      aria-label="Leaderboard sections"
      className="flex flex-wrap items-center gap-1.5 p-1.5 rounded bg-retro-surface border-2 border-retro-border-strong mb-4"
    >
      <PixelButton
        asChild
        variant={active === 'overview' ? 'solid' : 'ghost'}
        tone={active === 'overview' ? 'cyan' : 'neutral'}
        size="sm"
      >
        <Link to="/leaderboard">OVERVIEW</Link>
      </PixelButton>

      <PixelButton
        asChild
        variant={active === 'individual' ? 'solid' : 'ghost'}
        tone={active === 'individual' ? 'purple' : 'neutral'}
        size="sm"
      >
        <Link to="/leaderboard/individual" search={yearSearch}>
          INDIVIDUAL
        </Link>
      </PixelButton>

      <PixelButton
        asChild
        variant={active === 'teams' ? 'solid' : 'ghost'}
        tone={active === 'teams' ? 'cyan' : 'neutral'}
        size="sm"
      >
        <Link to="/leaderboard/teams" search={yearSearch}>
          TEAMS
        </Link>
      </PixelButton>

      <PixelButton
        asChild
        variant={active === 'time-trials' ? 'solid' : 'ghost'}
        tone={active === 'time-trials' ? 'gold' : 'neutral'}
        size="sm"
      >
        <Link to="/leaderboard/time-trials">TIME TRIALS</Link>
      </PixelButton>
    </nav>
  )
}
