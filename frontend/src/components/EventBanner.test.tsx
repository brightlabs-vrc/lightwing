// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, fireEvent, cleanup } from '@testing-library/react'
import { EventBanner } from './EventBanner'

afterEach(cleanup)

describe('EventBanner', () => {
  it('renders a deterministic SVG fallback when bannerUrl is omitted', () => {
    const { container } = render(
      <EventBanner
        id="evt_123"
        name="Mile Championship"
        classRestriction="G1"
        tag="OFFICIAL"
        variant="hero"
      />,
    )

    const svg = container.querySelector('svg')
    expect(svg).not.toBeNull()
    expect(svg?.textContent).toContain('G1')
  })

  it('renders custom bannerUrl image and falls back to generated SVG on error', () => {
    const onBannerImageError = vi.fn()
    const { container, getByAltText } = render(
      <EventBanner
        id="evt_456"
        name="Summer Sprint"
        bannerUrl="https://example.com/broken.png"
        classRestriction="G3"
        variant="hero"
        onBannerImageError={onBannerImageError}
      />,
    )

    const img = getByAltText('Summer Sprint') as HTMLImageElement
    expect(img).toBeTruthy()
    expect(container.querySelector('svg')).toBeNull()

    fireEvent.error(img)

    expect(onBannerImageError).toHaveBeenCalledTimes(1)
    const fallbackSvg = container.querySelector('svg')
    expect(fallbackSvg).not.toBeNull()
    expect(fallbackSvg?.textContent).toContain('G3')
  })

  it('resets image error state when id or bannerUrl changes', () => {
    const { rerender, getByAltText, container } = render(
      <EventBanner
        id="evt_1"
        name="Event One"
        bannerUrl="https://example.com/broken.png"
        variant="hero"
      />,
    )

    fireEvent.error(getByAltText('Event One'))
    expect(container.querySelector('svg')).not.toBeNull()

    rerender(
      <EventBanner
        id="evt_2"
        name="Event Two"
        bannerUrl="https://example.com/valid.png"
        variant="hero"
      />,
    )

    const nextImg = getByAltText('Event Two') as HTMLImageElement
    expect(nextImg.src).toBe('https://example.com/valid.png')
    expect(container.querySelector('svg')).toBeNull()
  })

  it('suppresses internal top-right owner badge when hideOwnerBadge is true', () => {
    const { queryByAltText, rerender } = render(
      <EventBanner
        id="evt_789"
        name="Constellation Final"
        ownerName="Celestial Events"
        ownerLogo="https://example.com/celestial.png"
        variant="hero"
        hideOwnerBadge
      />,
    )

    expect(queryByAltText('Celestial Events')).toBeNull()

    rerender(
      <EventBanner
        id="evt_789"
        name="Constellation Final"
        ownerName="Celestial Events"
        ownerLogo="https://example.com/celestial.png"
        variant="hero"
        hideOwnerBadge={false}
      />,
    )

    expect(queryByAltText('Celestial Events')).not.toBeNull()
  })
})

