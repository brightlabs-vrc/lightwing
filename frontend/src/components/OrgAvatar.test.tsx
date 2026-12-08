// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest'
import { render, fireEvent, cleanup } from '@testing-library/react'
import { OrgAvatar } from './OrgAvatar'

afterEach(cleanup)

describe('OrgAvatar', () => {
  it('renders the organization logo image when provided', () => {
    const { getByAltText } = render(
      <OrgAvatar name="Project UMA" logo="https://example.com/uma.png" size="lg" />,
    )

    const img = getByAltText('Project UMA') as HTMLImageElement
    expect(img).toBeTruthy()
    expect(img.src).toBe('https://example.com/uma.png')
  })

  it('falls back to initials monogram when logo is absent', () => {
    const { container, queryByRole } = render(<OrgAvatar name="Bright Labs" />)

    expect(queryByRole('img')).toBeNull()
    expect(container.textContent).toBe('BL')
  })

  it('falls back to initials when the logo image fails to load and resets on logo change', () => {
    const { getByAltText, container, rerender } = render(
      <OrgAvatar name="Celestial Events" logo="https://example.com/broken.png" />,
    )

    fireEvent.error(getByAltText('Celestial Events'))
    expect(container.querySelector('img')).toBeNull()
    expect(container.textContent).toBe('CE')

    rerender(
      <OrgAvatar name="Celestial Events" logo="https://example.com/fixed.png" />,
    )
    const img = getByAltText('Celestial Events') as HTMLImageElement
    expect(img.src).toBe('https://example.com/fixed.png')
  })
})
