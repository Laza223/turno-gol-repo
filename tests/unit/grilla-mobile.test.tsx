// @vitest-environment happy-dom
/**
 * La Grilla en el celular (rediseño mobile, 2026-12-07): fecha corta en la
 * barra, menú de vista, tira de "sin cobrar" con dos toques, columnas según
 * la cantidad de canchas y tarjetas angostas con monto corto.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { ADMIN_HEADER_SLOT_ID } from '@/components/layout/admin-header-slot'
import { GridHeaderBar, shortDateLabel } from '@/components/booking/grid/GridHeaderBar'
import { phoneColClass } from '@/components/booking/grid/GridScroller'
import { BookingCard } from '@/components/booking/BookingCard'
import { GrillaTabs } from '@/app/(admin)/grilla/GrillaTabs'
import { formatArsCompact } from '@/lib/format'
import type { GridBooking } from '@/lib/booking/grid-cells'

beforeEach(() => {
  const host = document.createElement('div')
  host.id = ADMIN_HEADER_SLOT_ID
  document.body.appendChild(host)
})

afterEach(() => {
  cleanup()
  document.getElementById(ADMIN_HEADER_SLOT_ID)?.remove()
})

describe('formatArsCompact', () => {
  it('abrevia miles y millones, sin centavos', () => {
    expect(formatArsCompact(3_800_000)).toBe('$38k')
    expect(formatArsCompact(3_850_000)).toBe('$38,5k')
    expect(formatArsCompact(120_000_000)).toBe('$1,2M')
    expect(formatArsCompact(90_000)).toBe('$900')
  })
})

describe('shortDateLabel', () => {
  it('"Dom 6 dic", sin puntos', () => {
    expect(shortDateLabel('2026-12-06')).toBe('Dom 6 dic')
    expect(shortDateLabel('2026-09-25')).toBe('Vie 25 sept')
  })
})

describe('phoneColClass', () => {
  it('hasta 3 canchas reparten el ancho; desde 4, 112 px cada una', () => {
    expect(phoneColClass(1)).toBe('[--tg-col:0px]')
    expect(phoneColClass(3)).toBe('[--tg-col:0px]')
    expect(phoneColClass(5)).toBe('[--tg-col:7rem]')
  })
})

function bar(over: Partial<Parameters<typeof GridHeaderBar>[0]> = {}) {
  const props = {
    date: '2026-12-06',
    dateLabel: 'Dom 6 de diciembre',
    today: '2026-12-06',
    resolveToday: () => '2026-12-06',
    onNavigate: vi.fn(),
    highlightPending: false,
    onToggleHighlight: vi.fn(),
    onToggleBatchSelect: vi.fn(),
    ...over,
  }
  render(<GridHeaderBar {...props} />)
  return props
}

describe('GridHeaderBar en el celular', () => {
  it('la barra de arriba esconde la marca y no tiene flechas', () => {
    bar()
    const slot = document.getElementById(ADMIN_HEADER_SLOT_ID)!
    const phoneRow = slot.querySelector('[data-title-back]')!
    expect(phoneRow).not.toBeNull()
    expect(
      within(phoneRow as HTMLElement).queryByRole('button', { name: 'Día anterior' }),
    ).toBeNull()
    expect(
      within(phoneRow as HTMLElement).getByRole('button', { name: /Elegir otra fecha/ }),
    ).toHaveTextContent('Dom 6 dic')
  })

  it('"Hoy" aparece solo mirando otro día', () => {
    bar()
    const slot = document.getElementById(ADMIN_HEADER_SLOT_ID)!
    const phoneRow = slot.querySelector('[data-title-back]') as HTMLElement
    expect(within(phoneRow).queryByRole('button', { name: 'Hoy' })).toBeNull()
    cleanup()
    document.getElementById(ADMIN_HEADER_SLOT_ID)!.innerHTML = ''

    const props = bar({ date: '2026-12-04' })
    const row = document
      .getElementById(ADMIN_HEADER_SLOT_ID)!
      .querySelector('[data-title-back]') as HTMLElement
    fireEvent.click(within(row).getByRole('button', { name: 'Hoy' }))
    expect(props.onNavigate).toHaveBeenCalledWith('2026-12-06')
  })

  it('sin nada para cobrar no hay tira', () => {
    bar({ pendingSummary: { totalCents: 0, count: 0 } })
    expect(screen.queryByRole('button', { name: /Saldar varios/ })).toBeNull()
  })

  it('de noche el texto abre Cobrar varios y "Saldar varios" prende la selección', () => {
    const onOpenChargeMany = vi.fn()
    const props = bar({ pendingSummary: { totalCents: 12_000_000, count: 3 }, onOpenChargeMany })
    fireEvent.click(screen.getAllByRole('button', { name: /3 sin cobrar.*Cobrar$/ })[0]!)
    expect(onOpenChargeMany).toHaveBeenCalledOnce()
    fireEvent.click(screen.getByRole('button', { name: /Saldar varios/ }))
    expect(props.onToggleBatchSelect).toHaveBeenCalledOnce()
  })

  it('otro día el texto resalta los turnos; en selección dice "Cancelar selección"', () => {
    const props = bar({
      pendingSummary: { totalCents: 12_000_000, count: 3 },
      batchSelecting: true,
    })
    const strip = screen.getAllByRole('button', { name: /Resaltar esos turnos/ })
    fireEvent.click(strip[strip.length - 1]!)
    expect(props.onToggleHighlight).toHaveBeenCalledOnce()
    expect(screen.getByRole('button', { name: 'Cancelar selección' })).toBeTruthy()
  })
})

describe('Menú de vista', () => {
  it('lleva a Día, Semana y Lista y marca la que se está mirando', () => {
    render(<GrillaTabs active="day" date="2026-12-06" courtId="c1" />)
    const trigger = screen.getByRole('button', { name: 'Vista: Día. Cambiar vista' })
    fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false, pointerType: 'mouse' })
    const menu = screen.getByRole('menu')
    expect(within(menu).getByRole('menuitem', { name: 'Día' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    expect(within(menu).getByRole('menuitem', { name: 'Semana' })).toHaveAttribute(
      'href',
      '/grilla?view=week&date=2026-12-06&court=c1',
    )
    expect(within(menu).getByRole('menuitem', { name: 'Lista' })).toHaveAttribute(
      'href',
      '/reservas',
    )
  })
})

const owed: GridBooking = {
  id: 'b1',
  courtId: 'c1',
  date: '2026-06-12',
  timeStart: '16:00',
  timeEnd: '17:00',
  status: 'confirmed',
  type: 'spontaneous',
  guestName: null,
  playerFirstName: 'Tomás',
  playerLastName: 'García',
  priceSnapshot: 3_800_000,
  pending: 3_800_000,
  totalPaid: 0,
}

describe('BookingCard en el celular', () => {
  const card = (density?: 'roomy' | 'tight') =>
    render(
      <BookingCard
        booking={owed}
        timeStart="16:00"
        isPast={false}
        ended
        col={0}
        row={0}
        courtName="Cancha 1"
        density={density}
      />,
    )

  it('angosta: monto corto, solo debajo de lg', () => {
    card('tight')
    expect(screen.getByText('$38k')).toHaveClass('lg:hidden')
  })

  it('sin density (la semana) no hay monto corto', () => {
    card()
    expect(screen.queryByText('$38k')).toBeNull()
  })
})
