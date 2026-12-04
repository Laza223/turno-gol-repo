// @vitest-environment happy-dom
import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

// Rediseño de botones (2026-12-03): todo botón del panel mide 48 px en el teléfono y 40 px desde
// `md`, en cualquier tamaño. `sm` solo achica texto y padding.
describe('Primitives mobile-first touch target cascade', () => {
  it('Button default has h-12 (mobile) + md:h-10 (desktop)', () => {
    const { container } = render(<Button>Test</Button>)
    const btn = container.querySelector('button')!
    expect(btn.className).toMatch(/\bh-12\b/)
    expect(btn.className).toMatch(/\bmd:h-10\b/)
  })

  it('Button sm keeps h-12 (mobile) + md:h-10 (desktop)', () => {
    const { container } = render(<Button size="sm">Test</Button>)
    const btn = container.querySelector('button')!
    expect(btn.className).toMatch(/\bh-12\b/)
    expect(btn.className).toMatch(/\bmd:h-10\b/)
  })

  it('Button icon has h-12 w-12 (mobile) + md:h-10 md:w-10 (desktop)', () => {
    const { container } = render(
      <Button size="icon" aria-label="x">
        i
      </Button>,
    )
    const btn = container.querySelector('button')!
    expect(btn.className).toMatch(/\bh-12\b/)
    expect(btn.className).toMatch(/\bw-12\b/)
    expect(btn.className).toMatch(/\bmd:h-10\b/)
    expect(btn.className).toMatch(/\bmd:w-10\b/)
  })

  it('Button lg is taller: h-14 (mobile) + md:h-12 (desktop)', () => {
    const { container } = render(<Button size="lg">Test</Button>)
    const btn = container.querySelector('button')!
    expect(btn.className).toMatch(/\bh-14\b/)
    expect(btn.className).toMatch(/\bmd:h-12\b/)
  })

  it('Input has h-11 (mobile) + md:h-10 (desktop)', () => {
    const { container } = render(<Input placeholder="x" />)
    const input = container.querySelector('input')!
    expect(input.className).toMatch(/\bh-11\b/)
    expect(input.className).toMatch(/\bmd:h-10\b/)
  })
})
