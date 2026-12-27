import React from 'react'

export const RankBadge: React.FC<{ rank: number }> = ({ rank }) => {
  if (rank === 1) {
    return (
      <span className="inline-flex items-center justify-center gap-1 px-2.5 py-1 rounded-full bg-amber-400 text-slate-950 font-bold text-xs shadow whitespace-nowrap">
        <span>🥇</span>
        <span>1</span>
      </span>
    )
  }
  if (rank === 2) {
    return (
      <span className="inline-flex items-center justify-center gap-1 px-2.5 py-1 rounded-full bg-slate-300 text-slate-900 font-bold text-xs shadow whitespace-nowrap">
        <span>🥈</span>
        <span>2</span>
      </span>
    )
  }
  if (rank === 3) {
    return (
      <span className="inline-flex items-center justify-center gap-1 px-2.5 py-1 rounded-full bg-amber-700 text-amber-100 font-bold text-xs shadow whitespace-nowrap">
        <span>🥉</span>
        <span>3</span>
      </span>
    )
  }
  return <span className="text-retro-muted font-bold">#{rank}</span>
}
