// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { PendingLines } from '@/app/(admin)/caja/cuentas/PendingLines'
import CompleteBookingDialog from '@/app/(admin)/reservas/CompleteBookingDialog'
import { TooltipProvider } from '@/components/ui/tooltip'
import type { StreetMoneyRow } from '@/modules/cashflow/street-money.service'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))

afterEach(cleanup)

/** Cómo llega guardado un teléfono → el número que tiene que abrir WhatsApp. */
const DIALABLE: [saved: string, digits: string][] = [
  // El formulario de perfil borra el 9 al guardar.
  ['+54 2323 000000', '5492323000000'],
  ['+54 9 2323 000000', '5492323000000'],
  // Cargado a mano por el staff, sin código de país.
  ['2323 000000', '5492323000000'],
  ['02323 15 000000', '5492323000000'],
  ['9 2323 000000', '5492323000000'],
  // Otro país declarado con +: va tal cual.
  ['+598 99 000 000', '59899000000'],
  ['+45 20 00 00 00', '4520000000'],
]

/** Sin número marcable no se ofrece el botón. */
const NOT_DIALABLE = ['15 000000', '000000', 'no tiene']

function unpaidBooking(contactPhone: string | null): StreetMoneyRow {
  return {
    origin: 'booking',
    refId: 'b1',
    debtorName: 'Juan Pérez',
    pendingCents: 1_000_000,
    paidCents: 0,
    since: new Date('2026-12-01T23:00:00Z'),
    courtName: 'Cancha 1',
    date: '2026-12-01',
    timeStart: '20:00:00',
    timeEnd: '21:00:00',
    playerId: null,
    abonadoId: null,
    contactPhone,
  }
}

function openUnpaidBookings(contactPhone: string | null) {
  render(
    <TooltipProvider>
      <PendingLines
        rows={[unpaidBooking(contactPhone)]}
        nowMs={Date.parse('2026-12-02T12:00:00Z')}
        onCharge={vi.fn()}
        onCancelTab={vi.fn()}
      />
    </TooltipProvider>,
  )
  fireEvent.click(screen.getByRole('button', { name: /turno no cobrado/ }))
  return within(screen.getByRole('dialog'))
}

function openCompleteDialog(phones: { playerPhone?: string | null; guestPhone: string | null }) {
  render(
    <CompleteBookingDialog
      booking={{
        id: 'b1',
        priceSnapshot: 2_000_000,
        depositAmount: 0,
        depositStatus: 'not_required',
        paymentMethod: null,
        guestName: 'Juan Pérez',
        chargesTotal: 0,
        ...phones,
      }}
      label="Cancha 1 · 20:00"
      onClose={vi.fn()}
      completeAndChargeAction={vi.fn()}
    />,
  )
  return within(screen.getByRole('dialog'))
}

function linkTarget(link: HTMLElement) {
  const url = new URL(link.getAttribute('href') ?? '')
  return { host: url.host, digits: url.pathname.slice(1), text: url.searchParams.get('text') }
}

describe('Caja › Cuentas: reclamo por WhatsApp de un turno sin cobrar', () => {
  const NAME = 'Escribirle por WhatsApp a Juan Pérez'

  it.each(DIALABLE)('"%s" abre el chat de %s', (saved, digits) => {
    const link = openUnpaidBookings(saved).getByRole('link', { name: NAME })

    expect(linkTarget(link)).toMatchObject({ host: 'wa.me', digits })
    expect(linkTarget(link).text).toContain('Quedó un saldo pendiente')
  })

  it.each([...NOT_DIALABLE, null])('con "%s" no ofrece el botón, pero sí cobrar', (saved) => {
    const dialog = openUnpaidBookings(saved)

    expect(dialog.queryByRole('link', { name: NAME })).toBeNull()
    expect(dialog.getByRole('button', { name: /^Cobrar/ })).toBeInTheDocument()
  })
})

describe('"Dar por jugado" con saldo: aviso por WhatsApp', () => {
  it.each(DIALABLE)('"%s" abre el chat de %s', (saved, digits) => {
    const link = openCompleteDialog({ guestPhone: saved }).getByRole('link', { name: 'WhatsApp' })

    expect(linkTarget(link)).toMatchObject({ host: 'wa.me', digits })
    expect(linkTarget(link).text).toContain('Quedó un saldo pendiente')
  })

  it('el teléfono del jugador registrado también pasa por el normalizador', () => {
    const dialog = openCompleteDialog({ playerPhone: '+54 2323 000000', guestPhone: null })

    expect(linkTarget(dialog.getByRole('link', { name: 'WhatsApp' })).digits).toBe('5492323000000')
  })

  it.each(NOT_DIALABLE)('con "%s" muestra el contacto sin botón', (saved) => {
    const dialog = openCompleteDialog({ guestPhone: saved })

    expect(dialog.getByText(new RegExp(`Juan Pérez · ${saved}`))).toBeInTheDocument()
    expect(dialog.queryByRole('link', { name: 'WhatsApp' })).toBeNull()
  })
})
