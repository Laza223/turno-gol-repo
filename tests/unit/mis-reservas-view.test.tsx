// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { addDays } from '@/shared/dates/art'

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }))
vi.mock('@/hooks/use-toast', () => ({ toast: vi.fn(), useToast: () => ({ toast: vi.fn() }) }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))

import {
  MisReservasView,
  type MisReservasBookingRow,
} from '@/app/(player)/mis-reservas/MisReservasView'

/**
 * La proyección de la query de /mis-reservas ya cocinada por la page (`ended`, `share_href`,
 * `price_snapshot: null` con precios ocultos…). Acá se mira lo que la vista hace con ella.
 */
const TODAY = '2026-03-14'

const row = (overrides: Partial<MisReservasBookingRow> = {}): MisReservasBookingRow => {
  const date = overrides.date ?? '2026-03-16'
  return {
    id: 'b-1',
    date,
    starts_on: date,
    time_start: '20:00:00',
    time_end: '21:00:00',
    type: 'spontaneous',
    status: 'confirmed',
    price_snapshot: 1500000,
    court_name: 'Cancha 2',
    court_format: 7,
    tenant_name: 'Complejo Demo',
    tenant_slug: 'complejo-demo',
    address: 'Av. Siempreviva 742, Rosario',
    directions_href: 'https://www.google.com/maps/search/?api=1&query=x',
    share_href: 'https://wa.me/?text=hola',
    ended: false,
    canceled_by: null,
    has_review: false,
    cancellation_outcome: 'no_deposit',
    deposit_amount: 0,
    deposit_status: 'not_required',
    ...overrides,
  }
}

function renderView(
  bookings: MisReservasBookingRow[],
  props: { tab?: 'proximos' | 'historial'; page?: number; rivalEnabled?: boolean } = {},
) {
  return render(
    <MisReservasView
      bookings={bookings}
      tab={props.tab ?? 'proximos'}
      today={TODAY}
      upcomingCount={bookings.length}
      cancelAction={async () => ({ success: false, error: 'x' })}
      page={props.page ?? 0}
      total={bookings.length}
      pageSize={20}
      rivalEnabled={props.rivalEnabled}
      payDepositAction={async () => undefined}
    />,
  )
}

const card = (id: string) => document.getElementById(`reserva-${id}-cuando`)!.closest('li')!

afterEach(cleanup)

describe('MisReservasView — pestañas', () => {
  it('son un <nav> con nombre y la activa lleva aria-current="page"', () => {
    renderView([row()], { tab: 'historial' })
    const nav = screen.getByRole('navigation', { name: 'Tus reservas' })
    expect(within(nav).getByRole('link', { name: 'Historial' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    expect(within(nav).getByRole('link', { name: 'Próximos' })).not.toHaveAttribute('aria-current')
    expect(within(nav).getByRole('link', { name: 'Historial' })).toHaveAttribute(
      'href',
      '/mis-reservas?tab=historial',
    )
  })
})

describe('MisReservasView — la próxima, primero y completa', () => {
  it('la primera de Próximos trae día, hora, cancha con formato, dirección, grupo y cómo llegar', () => {
    renderView([row({ id: 'a', date: TODAY }), row({ id: 'b' })])
    const first = within(card('a'))
    expect(first.getByText('Hoy')).toBeInTheDocument()
    expect(first.getByText('20:00 a 21:00')).toBeInTheDocument()
    expect(first.getByText(/Cancha 2 · Fútbol 7/)).toBeInTheDocument()
    expect(first.getByText('Av. Siempreviva 742, Rosario')).toBeInTheDocument()
    expect(first.getByRole('link', { name: 'Avisarle al grupo' })).toHaveAttribute(
      'href',
      'https://wa.me/?text=hola',
    )
    expect(first.getByRole('link', { name: 'Cómo llegar' })).toBeInTheDocument()
  })

  it('el resto de las tarjetas va compacto: sin dirección, grupo ni cómo llegar', () => {
    renderView([row({ id: 'a' }), row({ id: 'b' })])
    const second = within(card('b'))
    expect(second.queryByText('Av. Siempreviva 742, Rosario')).toBeNull()
    expect(second.queryByRole('link', { name: 'Avisarle al grupo' })).toBeNull()
    expect(second.queryByRole('link', { name: 'Cómo llegar' })).toBeNull()
  })

  it('en la página 2 o en Historial ninguna es "la próxima"', () => {
    renderView([row({ id: 'a' })], { page: 1 })
    expect(screen.queryByRole('link', { name: 'Avisarle al grupo' })).toBeNull()
  })

  it('"Mañana" para el día siguiente', () => {
    renderView([row({ id: 'a', date: '2026-03-15' })])
    expect(within(card('a')).getByText('Mañana')).toBeInTheDocument()
  })
})

describe('MisReservasView — cada tarjeta se abre', () => {
  it('la confirmada lleva a /reserva/{id}/exito y no hay nada interactivo adentro de un <a>', () => {
    renderView([row({ id: 'a', deposit_status: 'paid', deposit_amount: 500000 })])
    const link = within(card('a')).getByRole('link', { name: /20:00 a 21:00/ })
    expect(link).toHaveAttribute('href', '/reserva/a/exito')
    expect(link.querySelectorAll('a, button, input, select, textarea, [tabindex]')).toHaveLength(0)
    // Y las acciones siguen ahí, fuera del link.
    expect(within(card('a')).getByRole('button', { name: 'Cancelar' })).toBeInTheDocument()
    expect(link.contains(within(card('a')).getByRole('button', { name: 'Cancelar' }))).toBe(false)
  })

  it('esperando seña con margen: no abre nada, ofrece "Pagar la seña" y explica que el turno se libera', () => {
    renderView([row({ id: 'a', status: 'pending_payment', share_href: null, pay_deposit: 'open' })])
    const c = within(card('a'))
    expect(c.queryByRole('link', { name: /20:00 a 21:00/ })).toBeNull()
    expect(c.getByText(/el turno se libera/)).toBeInTheDocument()
    const pay = c.getByRole('button', { name: 'Pagar la seña' })
    // El turno que se paga va por descripción, como las demás acciones de la tarjeta.
    expect(pay).toHaveAccessibleDescription(/20:00 a 21:00|Cancha 2/)
    const form = pay.closest('form')!
    expect(new FormData(form).get('bookingId')).toBe('a')
  })

  it('esperando seña con un pago en curso: no ofrece pagar otra vez', () => {
    renderView([
      row({ id: 'a', status: 'pending_payment', share_href: null, pay_deposit: 'processing' }),
    ])
    const c = within(card('a'))
    expect(c.queryByRole('button', { name: 'Pagar la seña' })).toBeNull()
    expect(c.getByText(/Tu pago se está procesando/)).toBeInTheDocument()
  })

  it('esperando seña sin margen: ni botón ni "Falta pagar", el turno se está liberando', () => {
    renderView([
      row({ id: 'a', status: 'pending_payment', share_href: null, pay_deposit: 'closed' }),
    ])
    const c = within(card('a'))
    expect(c.queryByRole('button', { name: 'Pagar la seña' })).toBeNull()
    expect(c.queryByText(/Falta pagar/)).toBeNull()
    expect(c.getByText(/El turno se está liberando/)).toBeInTheDocument()
  })

  it('esperando seña con MercadoPago del complejo caído: no dice que se terminó el tiempo', () => {
    renderView([
      row({ id: 'a', status: 'pending_payment', share_href: null, pay_deposit: 'unavailable' }),
    ])
    const c = within(card('a'))
    expect(c.queryByRole('button', { name: 'Pagar la seña' })).toBeNull()
    expect(c.queryByText(/Se terminó el tiempo/)).toBeNull()
    expect(c.getByText(/Por ahora no se puede pagar la seña desde acá/)).toBeInTheDocument()
  })

  it('los botones repetidos conservan su nombre exacto y llevan el contexto por descripción', () => {
    renderView([row({ id: 'a' })])
    const cancel = within(card('a')).getByRole('button', { name: 'Cancelar' })
    expect(cancel).toHaveAccessibleDescription(/20:00 a 21:00|Cancha 2/)
  })
})

describe('MisReservasView — seña, pago y precios ocultos', () => {
  it('señada se marca como tal, con el monto de la seña', () => {
    renderView([row({ id: 'a', deposit_status: 'paid', deposit_amount: 500000 })])
    expect(within(card('a')).getByText(/Seña pagada \$\s5\.000/)).toBeInTheDocument()
    expect(within(card('a')).queryByText(/Se paga en el complejo/)).toBeNull()
  })

  it('sin seña dice "Se paga en el complejo"', () => {
    renderView([row({ id: 'a' })])
    expect(within(card('a')).getByText(/Se paga en el complejo/)).toBeInTheDocument()
  })

  it('con precios visibles muestra el monto del turno', () => {
    renderView([row({ id: 'a' })])
    expect(within(card('a')).getByText(/Turno \$\s15\.000/)).toBeInTheDocument()
  })

  it('con precios ocultos no hay ningún monto del turno en el DOM ni en un aria-label, pero la seña propia sí', () => {
    const { container } = renderView([
      row({ id: 'a', price_snapshot: null, deposit_status: 'paid', deposit_amount: 500000 }),
      row({
        id: 'b',
        price_snapshot: null,
        status: 'canceled_refunded',
        canceled_by: 'player',
        deposit_status: 'refunded',
        deposit_amount: 500000,
        refund: {
          amountCents: 500000,
          state: 'pending',
          settledMethod: null,
          settledAt: null,
          bookingCode: 'ABC123',
          dateLabel: '16/03',
          timeLabel: '20:00',
          tenantName: 'Complejo Demo',
          tenantWhatsapp: null,
          tenantPhone: '3415550000',
          tenantEmail: 'hola@demo.test',
        },
      }),
    ])
    const text = container.textContent ?? ''
    expect(text).not.toMatch(/15\.000/)
    expect(text).not.toMatch(/Turno \$/)
    for (const el of container.querySelectorAll('[aria-label]')) {
      expect(el.getAttribute('aria-label')).not.toMatch(/\$/)
    }
    // La seña propia y la devolución siguen a la vista.
    expect(within(card('a')).getByText(/Seña pagada \$\s5\.000/)).toBeInTheDocument()
    expect(within(card('b')).getByText('Devolución pendiente')).toBeInTheDocument()
    expect(within(card('b')).getByText(/\$\s5\.000/)).toBeInTheDocument()
  })
})

describe('MisReservasView — estados que dicen qué pasó', () => {
  it('cancelada dice quién la canceló sin repetir la palabra del badge', () => {
    renderView(
      [
        row({ id: 'a', status: 'canceled_refunded', canceled_by: 'player' }),
        row({ id: 'b', status: 'canceled_no_refund', canceled_by: 'admin' }),
      ],
      { tab: 'historial' },
    )
    expect(within(card('a')).getByText('La cancelaste vos.')).toBeInTheDocument()
    expect(within(card('b')).getByText('La canceló el complejo.')).toBeInTheDocument()
    // El badge sigue siendo el único nodo "Cancelada" (strict mode de los e2e).
    expect(within(card('a')).getAllByText('Cancelada')).toHaveLength(1)
    expect(within(card('a')).getAllByText(/cancelada/i)).toHaveLength(1)
  })

  it('ausente se explica, sin rojo de alarma', () => {
    renderView([row({ id: 'a', status: 'no_show' })], { tab: 'historial' })
    const c = within(card('a'))
    expect(c.getByText(/No te presentaste a este turno/)).toBeInTheDocument()
    const badge = c.getByText('Ausente').closest('span')!
    expect(badge.className).not.toMatch(/red|destructive/)
  })

  it('expirada dice que no se pagó a tiempo', () => {
    renderView([row({ id: 'a', status: 'expired' })], { tab: 'historial' })
    expect(within(card('a')).getByText(/No se pagó la seña a tiempo/)).toBeInTheDocument()
  })

  it('"Reservar de nuevo" lleva a la ficha en ese día y formato, en jugadas, canceladas, expiradas y ausentes', () => {
    const statuses = ['completed', 'canceled_refunded', 'canceled_no_refund', 'expired', 'no_show']
    renderView(
      statuses.map((status, i) =>
        row({ id: `s${i}`, status, date: '2026-03-10', court_format: 5, has_review: true }),
      ),
      { tab: 'historial' },
    )
    statuses.forEach((_, i) => {
      expect(
        within(card(`s${i}`)).getByRole('link', { name: 'Reservar de nuevo' }),
      ).toHaveAttribute('href', '/complejo-demo?date=2026-03-10&formato=5')
    })
  })

  it('una confirmada no ofrece "Reservar de nuevo"', () => {
    renderView([row({ id: 'a' })])
    expect(screen.queryByRole('link', { name: 'Reservar de nuevo' })).toBeNull()
  })
})

describe('MisReservasView — turno de hoy ya terminado', () => {
  it('no ofrece "Cancelar" y avisa que terminó', () => {
    renderView([row({ id: 'a', date: TODAY, ended: true })])
    expect(within(card('a')).queryByRole('button', { name: 'Cancelar' })).toBeNull()
    expect(within(card('a')).getByText('Este turno ya terminó.')).toBeInTheDocument()
  })

  it('el que todavía no terminó sí', () => {
    renderView([row({ id: 'a', date: TODAY, ended: false })])
    expect(within(card('a')).getByRole('button', { name: 'Cancelar' })).toBeInTheDocument()
  })
})

describe('MisReservasView — la próxima de verdad (ronda 2)', () => {
  it('un turno de hoy ya terminado no es "la próxima": lo es el siguiente que se juega', () => {
    renderView([
      row({ id: 'viejo', date: TODAY, ended: true, share_href: null }),
      row({ id: 'futuro', date: '2026-03-16' }),
    ])
    expect(within(card('futuro')).getByRole('link', { name: 'Avisarle al grupo' })).toBeVisible()
    expect(within(card('viejo')).queryByRole('link', { name: 'Avisarle al grupo' })).toBeNull()
    expect(within(card('viejo')).queryByText('Av. Siempreviva 742, Rosario')).toBeNull()
  })

  it('una esperando seña tampoco es la próxima, aunque vaya primera', () => {
    renderView([
      row({ id: 'pend', status: 'pending_payment', share_href: null }),
      row({ id: 'conf', date: '2026-03-17' }),
    ])
    expect(within(card('conf')).getByRole('link', { name: 'Cómo llegar' })).toBeVisible()
    expect(within(card('pend')).queryByRole('link', { name: 'Cómo llegar' })).toBeNull()
  })
})

describe('MisReservasView — cómo se lee el turno (ronda 2)', () => {
  it('el rango va con "a", no con raya, y la fecha sin coma', () => {
    renderView([row({ id: 'a', date: '2026-03-20' })])
    const c = within(card('a'))
    expect(c.getByText('20:00 a 21:00')).toBeInTheDocument()
    expect(c.queryByText(/–/)).toBeNull()
    expect(c.getByText('vie 20 mar')).toBeInTheDocument()
  })

  it('cada monto va en un fragmento que no se parte', () => {
    renderView([row({ id: 'a', deposit_status: 'paid', deposit_amount: 500000 })])
    for (const re of [/Seña pagada \$\s5\.000/, /Falta \$\s10\.000/]) {
      expect(within(card('a')).getByText(re)).toHaveClass('whitespace-nowrap')
    }
  })

  it('"Hoy" y "Mañana" salen del día físico (starts_on), no del día operativo', () => {
    // Complejo que cierra pasada la medianoche: el 00:00 del día operativo de hoy se juega mañana.
    renderView([
      row({
        id: 'a',
        date: TODAY,
        starts_on: '2026-03-15',
        time_start: '00:00',
        time_end: '01:00',
      }),
      row({ id: 'b', date: TODAY, starts_on: TODAY }),
    ])
    expect(within(card('a')).getByText('Mañana')).toBeInTheDocument()
    expect(within(card('b')).getByText('Hoy')).toBeInTheDocument()
  })

  it('el diálogo de cancelar nombra el día físico, no el operativo', async () => {
    renderView([
      row({
        id: 'a',
        date: TODAY,
        starts_on: '2026-03-15',
        time_start: '00:00',
        time_end: '01:00',
      }),
    ])
    fireEvent.click(within(card('a')).getByRole('button', { name: 'Cancelar' }))
    const dialog = await screen.findByRole('dialog')
    expect(dialog.textContent).toMatch(/dom 15 mar/)
    expect(dialog.textContent).not.toMatch(/sáb 14 mar/)
  })
})

describe('MisReservasView — acciones de la tarjeta en vidrio', () => {
  it('"Reservar de nuevo" es una píldora interior (pill-link) de 44 px', () => {
    renderView([row({ id: 'a', status: 'completed', has_review: true })], { tab: 'historial' })
    const link = within(card('a')).getByRole('link', { name: 'Reservar de nuevo' })
    expect(link.className).toMatch(/bg-portal-inner/)
    expect(link.className).toMatch(/min-h-11/)
  })

  it('las acciones van en `.pa-links` y "Cancelar" se empuja a la derecha, en rojo', () => {
    renderView([row({ id: 'a' }), row({ id: 'b', status: 'completed', has_review: false })])
    const review = within(card('b')).getByRole('button', { name: 'Dejar reseña' })
    expect(review).toHaveAttribute('data-ghost')
    expect(review.parentElement!.className).toMatch(/(^|\s)pa-links(\s|$)/)
    const cancel = within(card('a')).getByRole('button', { name: 'Cancelar' })
    expect(cancel).toHaveAttribute('data-ghost')
    expect(cancel.parentElement!.className).toMatch(/(^|\s)pa-links(\s|$)/)
    expect(cancel.className).toMatch(/(^|\s)pa-push(\s|$)/)
    // Rediseño de botones 2026-12-02 (5B): contorno rojo con ícono, solo abre la confirmación.
    expect(cancel.className).toMatch(/border-destructive/)
    expect(cancel.className).toMatch(/text-red-700/)
    expect(cancel.querySelector('svg')).not.toBeNull()
  })
})

describe('MisReservasView — piel de vidrio', () => {
  it('un solo h1 "Mis reservas" y la bajada', () => {
    renderView([row()])
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getByRole('heading', { level: 1, name: 'Mis reservas' })).toBeInTheDocument()
    expect(screen.getByText('Tenés 1 turno por jugar.')).toBeInTheDocument()
  })

  it('las pestañas son un control de vidrio con la píldora en la activa', () => {
    renderView([row()], { tab: 'historial' })
    const nav = screen.getByRole('navigation', { name: 'Tus reservas' })
    expect(nav.className).toMatch(/pa-seg/)
    const pill = nav.querySelector<HTMLElement>('.segmented-pill')!
    expect(pill).toHaveAttribute('aria-hidden', 'true')
    expect(pill.style.getPropertyValue('--i')).toBe('1')
    expect(pill.style.getPropertyValue('--n')).toBe('2')
  })

  it('cada tarjeta es una `li` de vidrio pintado; las pasadas van sin relleno', () => {
    renderView([row({ id: 'a' }), row({ id: 'b', status: 'completed' })])
    expect(card('a').className).toMatch(/pa-bk glass-painted/)
    expect(card('a').className).not.toMatch(/pa-bk--past/)
    expect(card('b').className).toMatch(/pa-bk--past/)
  })

  it('la etiqueta de estado toma el tono del sistema: confirmada y jugada verdes, cancelada y "Turno fijo" apagadas', () => {
    renderView(
      [
        row({ id: 'a', type: 'fixed' }),
        row({ id: 'b', status: 'completed' }),
        row({ id: 'c', status: 'canceled_refunded', canceled_by: 'player' }),
      ],
      { tab: 'historial' },
    )
    expect(within(card('a')).getByText('Confirmada').className).toBe('pa-tag')
    expect(within(card('a')).getByText('Turno fijo').className).toMatch(/pa-tag--off/)
    expect(within(card('b')).getByText('Jugada').className).toBe('pa-tag')
    expect(within(card('c')).getByText('Cancelada').className).toMatch(/pa-tag--off/)
  })

  it('la seña pendiente es una nota de aviso con "Pagar la seña" adentro', () => {
    renderView([row({ id: 'a', status: 'pending_payment', share_href: null, pay_deposit: 'open' })])
    const note = within(card('a')).getByText(/Falta pagar la seña/).parentElement!
    expect(note.className).toMatch(/pa-note--warn/)
    expect(within(note).getByRole('button', { name: 'Pagar la seña' })).toBeInTheDocument()
  })

  it('el "cuándo" y el nombre del complejo con su inicial como foto', () => {
    renderView([row({ id: 'a' })])
    const c = within(card('a'))
    expect(c.getByText('Complejo Demo')).toHaveClass('pa-bk__name')
    expect(card('a').querySelector('.pa-bk__pic')).toHaveTextContent('C')
  })

  it('vacío: sección de vidrio con su h2, la bajada y "Explorar complejos"', () => {
    renderView([], { tab: 'proximos' })
    const empty = screen.getByRole('region', { name: 'No tenés turnos por jugar' })
    expect(empty.className).toMatch(/rv-empty glass-painted/)
    expect(within(empty).getByRole('link', { name: 'Explorar complejos' })).toHaveAttribute(
      'href',
      '/explorar',
    )
  })

  it('cancelar abre la hoja de vidrio con el motivo en filas de una sola elección', async () => {
    renderView([row({ id: 'a' })])
    fireEvent.click(within(card('a')).getByRole('button', { name: 'Cancelar' }))
    const dialog = await screen.findByRole('dialog')
    const group = within(dialog).getByRole('radiogroup')
    expect(within(group).getAllByRole('radio').length).toBeGreaterThan(1)
    expect(within(group).getAllByRole('radio')[0]!.className).toMatch(/pa-opt/)
    expect(within(dialog).getByText('¿Por qué cancelás?')).toBeInTheDocument()
  })
})

describe('MisReservasView — "Armar el partido" (RIVAL)', () => {
  const armar = (c: HTMLElement) => within(c).queryByRole('link', { name: 'Armar el partido' })

  it('con el flag prendido, la próxima reserva lo ofrece hacia /rival/nuevo?reserva=<id>, sin tocar "Avisarle al grupo"', () => {
    renderView([row()], { rivalEnabled: true })
    const link = armar(card('b-1'))!
    expect(link.getAttribute('href')).toBe('/rival/nuevo?reserva=b-1')
    expect(within(card('b-1')).getByRole('link', { name: 'Avisarle al grupo' })).toBeTruthy()
  })

  it('va aparte, como extra, con una línea que dice qué hace (y la describe)', () => {
    renderView([row()], { rivalEnabled: true })
    const link = armar(card('b-1'))!
    const hint = within(card('b-1')).getByText(
      'Mandás un link y cada uno confirma con un toque. Ves quién viene y cuántos faltan.',
    )
    expect(link.getAttribute('aria-describedby')).toContain(hint.id)
    // No comparte fila con las acciones de la reserva.
    expect(link.closest('.pa-links')).toBeNull()
  })

  it('solo hasta hoy+7 (ART): +7 lo ofrece, +8 no (el schema no deja armar más lejos)', () => {
    renderView([row({ date: addDays(TODAY, 7) })], { rivalEnabled: true })
    expect(armar(card('b-1'))).not.toBeNull()
    cleanup()
    renderView([row({ date: addDays(TODAY, 8) })], { rivalEnabled: true })
    expect(armar(card('b-1'))).toBeNull()
  })

  it('con el flag apagado (o sin pasarlo) no aparece', () => {
    renderView([row()], { rivalEnabled: false })
    expect(armar(card('b-1'))).toBeNull()
    cleanup()
    renderView([row()])
    expect(armar(card('b-1'))).toBeNull()
  })

  it('solo en la próxima: la segunda reserva y el historial no lo llevan', () => {
    renderView([row({ id: 'b-1' }), row({ id: 'b-2' })], { rivalEnabled: true })
    expect(armar(card('b-1'))).not.toBeNull()
    expect(armar(card('b-2'))).toBeNull()
    cleanup()
    renderView([row({ status: 'completed' })], { tab: 'historial', rivalEnabled: true })
    expect(armar(card('b-1'))).toBeNull()
  })
})

describe('MisReservasView — escribirle al complejo', () => {
  const tenant_contact = { whatsapp: null, phone: '3415550000', email: 'hola@demo.test' }

  it('una próxima trae "Escribir al complejo" con el turno ya escrito en el mensaje', () => {
    renderView([row({ id: 'a', tenant_contact })])
    const link = within(card('a')).getByRole('link', { name: 'Escribir al complejo' })
    expect(link.getAttribute('href')).toMatch(/^https:\/\/wa\.me\//)
    expect(decodeURIComponent(link.getAttribute('href')!)).toMatch(/Cancha 2/)
  })

  it('una cancelada o jugada no lo ofrece, y sin contacto cargado tampoco', () => {
    renderView([row({ id: 'a', status: 'canceled_no_refund', tenant_contact }), row({ id: 'b' })], {
      tab: 'historial',
    })
    expect(within(card('a')).queryByRole('link', { name: /complejo/ })).toBeNull()
    expect(within(card('b')).queryByRole('link', { name: 'Escribir al complejo' })).toBeNull()
  })

  it('con otro año el día lleva el año, con el actual no', () => {
    renderView([row({ id: 'a', date: '2025-03-20' }), row({ id: 'b', date: '2026-03-20' })])
    expect(within(card('a')).getByText('jue 20 mar 2025')).toBeInTheDocument()
    expect(within(card('b')).getByText('vie 20 mar')).toBeInTheDocument()
  })
})
