import React from 'react'
import { PixelButton } from '@pxlkit/ui-kit'

interface PaginationProps {
  page: number
  pageSize: number
  total: number
  onPageChange: (page: number) => void
  onPageSizeChange?: (pageSize: number) => void
  variant?: 'default' | 'pixel'
}

export const Pagination: React.FC<PaginationProps> = ({
  page,
  pageSize,
  total,
  onPageChange,
  onPageSizeChange,
  variant = 'default',
}) => {
  const safePageSize = Math.max(1, pageSize)
  const totalPages = Math.max(1, Math.ceil(total / safePageSize))
  const safePage = Math.min(Math.max(1, page), totalPages)
  const startRange = total === 0 ? 0 : Math.min((safePage - 1) * safePageSize + 1, total)
  const endRange = total === 0 ? 0 : Math.min(safePage * safePageSize, total)

  const handlePageSizeChange = (nextSize: number) => {
    onPageSizeChange?.(nextSize)
    onPageChange(1)
  }

  if (variant === 'pixel') {
    return (
      <nav
        aria-label="Pagination"
        className="border-4 border-retro-border bg-retro-bg font-pixel pxl-shadow pxl-corner-sm flex flex-col sm:flex-row items-center justify-between gap-4 p-4 text-[11px] text-retro-text my-4"
      >
        <div>
          <span>
            SHOWING <strong className="text-retro-primary">{startRange}</strong>–<strong className="text-retro-primary">{endRange}</strong> OF{' '}
            <strong className="text-retro-primary">{total}</strong> RESULTS
          </span>
        </div>

        <div className="flex items-center gap-4 flex-wrap">
          {onPageSizeChange && (
            <div className="flex items-center gap-2">
              <span>SHOW:</span>
              <select
                aria-label="Results per page"
                value={pageSize}
                onChange={(e) => handlePageSizeChange(Number(e.target.value))}
                className="border-2 border-retro-border bg-retro-bg text-[11px] font-pixel text-retro-text p-1 pxl-corner-sm outline-none cursor-pointer focus:border-retro-primary"
              >
                <option value={5}>5</option>
                <option value={10}>10</option>
                <option value={20}>20</option>
                <option value={50}>50</option>
              </select>
            </div>
          )}

          <div className="flex items-center gap-3">
            <PixelButton
              type="button"
              variant="solid"
              tone="neutral"
              size="sm"
              onClick={() => onPageChange(safePage - 1)}
              disabled={safePage <= 1}
              className="pxl-btn-flat font-pixel text-[10px] h-8"
            >
              ◀ PREV
            </PixelButton>
            <span className="px-1 text-retro-muted">
              PAGE {safePage} OF {totalPages}
            </span>
            <PixelButton
              type="button"
              variant="solid"
              tone="neutral"
              size="sm"
              onClick={() => onPageChange(safePage + 1)}
              disabled={safePage >= totalPages}
              className="pxl-btn-flat font-pixel text-[10px] h-8"
            >
              NEXT ▶
            </PixelButton>
          </div>
        </div>
      </nav>
    )
  }

  return (
    <nav
      aria-label="Pagination"
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '12px',
        padding: '10px 16px',
        backgroundColor: 'var(--bgColor-muted, #f6f8fa)',
        borderTop: '1px solid var(--borderColor-default, #d0d7de)',
        borderBottomLeftRadius: '6px',
        borderBottomRightRadius: '6px',
        fontSize: '13px',
        color: 'var(--fgColor-muted, #636c76)',
      }}
    >
      <div>
        <span>
          Showing <strong style={{ color: 'var(--fgColor-default, #1f2328)' }}>{startRange}</strong>–
          <strong style={{ color: 'var(--fgColor-default, #1f2328)' }}>{endRange}</strong> of{' '}
          <strong style={{ color: 'var(--fgColor-default, #1f2328)' }}>{total}</strong> results
        </span>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '12px' }}>
        {onPageSizeChange && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span>Rows:</span>
            <select
              aria-label="Results per page"
              value={pageSize}
              onChange={(e) => handlePageSizeChange(Number(e.target.value))}
              style={{
                padding: '4px 8px',
                border: '1px solid var(--borderColor-default, #d0d7de)',
                borderRadius: '6px',
                backgroundColor: 'var(--bgColor-default, #ffffff)',
                color: 'var(--fgColor-default, #1f2328)',
                fontSize: '12px',
                cursor: 'pointer',
              }}
            >
              <option value={5}>5</option>
              <option value={10}>10</option>
              <option value={20}>20</option>
              <option value={50}>50</option>
            </select>
          </div>
        )}

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <button
            type="button"
            onClick={() => onPageChange(safePage - 1)}
            disabled={safePage <= 1}
            style={{
              padding: '5px 12px',
              border: '1px solid var(--borderColor-default, #d0d7de)',
              borderRadius: '6px',
              backgroundColor: safePage <= 1 ? 'var(--bgColor-muted, #f6f8fa)' : 'var(--bgColor-default, #ffffff)',
              cursor: safePage <= 1 ? 'not-allowed' : 'pointer',
              color: safePage <= 1 ? 'var(--fgColor-disabled, #8c959f)' : 'var(--fgColor-default, #1f2328)',
              fontWeight: 500,
              fontSize: '12px',
            }}
          >
            Previous
          </button>
          <span style={{ padding: '0 6px', fontSize: '12px', color: 'var(--fgColor-default, #1f2328)' }}>
            Page {safePage} of {totalPages}
          </span>
          <button
            type="button"
            onClick={() => onPageChange(safePage + 1)}
            disabled={safePage >= totalPages}
            style={{
              padding: '5px 12px',
              border: '1px solid var(--borderColor-default, #d0d7de)',
              borderRadius: '6px',
              backgroundColor: safePage >= totalPages ? 'var(--bgColor-muted, #f6f8fa)' : 'var(--bgColor-default, #ffffff)',
              cursor: safePage >= totalPages ? 'not-allowed' : 'pointer',
              color: safePage >= totalPages ? 'var(--fgColor-disabled, #8c959f)' : 'var(--fgColor-default, #1f2328)',
              fontWeight: 500,
              fontSize: '12px',
            }}
          >
            Next
          </button>
        </div>
      </div>
    </nav>
  )
}
