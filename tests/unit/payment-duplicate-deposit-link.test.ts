/**
 * Seña pagada dos veces: se vencen los links de seña de la reserva y al jugador
 * le llega un mail que no le dice que perdió el turno.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type * as MercadoPago from 'mercadopago'

const h = vi.hoisted(() => ({ update: vi.fn(), rows: vi.fn(), capture: vi.fn() }))

vi.mock('mercadopago', async (importOriginal) => {
  const actual = await importOriginal<typeof MercadoPago>()
  return {
    ...actual,
    Preference: class {
      update = h.update
    },
  }
})
vi.mock('@/shared/db/client', () => ({
  withTenantContext: async (_id: string, fn: (tx: unknown) => unknown) =>
    fn({ select: () => ({ from: () => ({ where: h.rows }) }) }),
}))
vi.mock('@/lib/sentry', () => ({ captureMessage: h.capture }))

import { MercadoPagoGateway } from '@/modules/payments/mp-gateway.implementation'
import { expireDepositLinks } from '@/modules/payments/payment.service'
import { renderPlayerLatePaymentRefunded } from '@/modules/notifications/templates/player-late-payment-refunded'

const gateway = new MercadoPagoGateway('token-en-claro', { plaintextToken: true })

beforeEach(() => {
  h.update.mockReset().mockResolvedValue({})
  h.rows.mockReset().mockResolvedValue([{ mpPreferenceId: 'pref-1' }, { mpPreferenceId: 'pref-2' }])
  h.capture.mockReset()
})

describe('expireDepositLinks', () => {
  it('vence cada preferencia de la reserva con una fecha apenas futura', async () => {
    const antes = Date.now()

    await expireDepositLinks('booking-1', 'tenant-1', gateway)

    expect(h.update.mock.calls.map((c) => c[0].id)).toEqual(['pref-1', 'pref-2'])
    const body = h.update.mock.calls[0]![0].updatePreferenceRequest
    expect(body.expires).toBe(true)
    const hasta = Date.parse(body.expiration_date_to)
    expect(hasta).toBeGreaterThan(antes)
    expect(hasta).toBeLessThanOrEqual(Date.now() + 60_000)
  })

  it('si MP falla en una, sigue con las otras, avisa y no tira', async () => {
    h.update.mockRejectedValueOnce(new Error('MP caído'))

    await expect(expireDepositLinks('booking-1', 'tenant-1', gateway)).resolves.toBeUndefined()

    expect(h.update).toHaveBeenCalledTimes(2)
    expect(h.capture).toHaveBeenCalledTimes(1)
  })

  it('si falla la lectura, tampoco tira', async () => {
    h.rows.mockRejectedValue(new Error('db caída'))

    await expect(expireDepositLinks('booking-1', 'tenant-1', gateway)).resolves.toBeUndefined()

    expect(h.update).not.toHaveBeenCalled()
    expect(h.capture).toHaveBeenCalledTimes(1)
  })
})

describe('mail al jugador por la seña pagada dos veces', () => {
  const data = {
    playerFirstName: 'Ana',
    courtName: 'Cancha 1',
    date: '10/03/2027',
    timeStart: '20:00',
    tenantName: 'Complejo <Test>',
    amountArs: '3.000,00',
  }

  it('dice que el turno sigue confirmado y que devuelve el complejo', () => {
    const mail = renderPlayerLatePaymentRefunded({ ...data, duplicate: true })

    expect(mail.subject).toContain('Tu turno está confirmado')
    expect(mail.text).toContain('sigue confirmado')
    expect(mail.text).toContain('$3.000,00')
    expect(mail.text).toContain('La devolución la hace Complejo <Test>')
    expect(mail.text).not.toContain('no quedó tomada')
    expect(mail.html).toContain('Complejo &lt;Test&gt;')
  })

  it('sin `duplicate` queda el aviso de pago tardío', () => {
    expect(renderPlayerLatePaymentRefunded(data).text).toContain('no quedó tomada')
  })
})
