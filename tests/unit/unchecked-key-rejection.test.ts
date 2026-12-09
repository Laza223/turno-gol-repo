import { beforeEach, describe, expect, it, vi } from 'vitest'

// Lista de las Server Actions cuya pantalla rota la clientIdempotencyKey ante una
// respuesta. Lo que rechazan ANTES de mirar la clave (rol, plan, límite de
// pedidos, función apagada) tiene que ir marcado: si no, la pantalla da por
// resuelto un envío que pudo haber entrado y lo próximo se registra dos veces.
// Una acción nueva que use `useUnconfirmedSubmit`, `useSlotCharges` o
// `sendSettlement` se suma acá.

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/modules/staff/guards', () => ({
  requireOperatorStaff: vi.fn(),
  requireAdminStaffAction: vi.fn(),
}))
vi.mock('@/shared/rate-limit/server-action', () => ({ adminRateLimited: vi.fn() }))
vi.mock('@/shared/db/client', () => ({ withTenantContext: vi.fn(), getDb: vi.fn() }))
vi.mock('@/shared/feature-flags', () => ({ isFeatureEnabled: vi.fn() }))

import { settleAbonadoPeriodAction } from '@/app/(admin)/abonados/actions'
import { createCashFlowAction } from '@/app/(admin)/caja/actions'
import {
  createTabAction,
  sellTicketAction,
  settleTabAction,
} from '@/app/(admin)/caja/cantina/actions'
import { chargeDebtAction } from '@/app/(admin)/caja/deudas/actions'
import {
  registerPurchaseAction,
  registerStockExitAction,
} from '@/app/(admin)/caja/productos/actions'
import {
  addBookingChargeAction,
  completeAndChargeBookingAction,
} from '@/app/(admin)/reservas/actions'
import { registerInscriptionPaymentAction } from '@/app/(admin)/torneos/actions'
import { requireOperatorStaff } from '@/modules/staff/guards'
import { withTenantContext } from '@/shared/db/client'
import { isFeatureEnabled } from '@/shared/feature-flags'
import { adminRateLimited } from '@/shared/rate-limit/server-action'

const ID = '11111111-1111-4111-8111-111111111111'
const KEY = '33333333-3333-4333-8333-333333333333'
const charges = [{ amount: 6_000_00, method: 'cash' as const }]
const lines = [{ productId: ID, qty: 1 }]
const booking = { bookingId: ID, charges, clientIdempotencyKey: KEY }

const ACTIONS: [string, () => Promise<unknown>][] = [
  [
    'settleAbonadoPeriodAction',
    () =>
      settleAbonadoPeriodAction({
        abonadoId: ID,
        kind: 'pack',
        creditsTotal: 4,
        paymentOrigin: 'caja',
        amount: 6_000_00,
        charges,
        clientIdempotencyKey: KEY,
      }),
  ],
  ['chargeDebtAction', () => chargeDebtAction(booking)],
  ['addBookingChargeAction', () => addBookingChargeAction(booking)],
  ['completeAndChargeBookingAction', () => completeAndChargeBookingAction(booking)],
  [
    'sellTicketAction',
    () => sellTicketAction({ lines, method: 'cash', clientIdempotencyKey: KEY }),
  ],
  [
    'createTabAction',
    () => createTabAction({ debtorName: 'Capitán', lines, clientIdempotencyKey: KEY }),
  ],
  ['settleTabAction', () => settleTabAction({ tabId: ID, charges, clientIdempotencyKey: KEY })],
  [
    'createCashFlowAction',
    () =>
      createCashFlowAction({
        type: 'income',
        category: 'other',
        method: 'cash',
        amount: 100_00,
        description: 'Hielo',
        clientIdempotencyKey: KEY,
      }),
  ],
  [
    'registerPurchaseAction',
    () => registerPurchaseAction({ productId: ID, units: 6, clientIdempotencyKey: KEY }),
  ],
  [
    'registerStockExitAction',
    () =>
      registerStockExitAction({
        productId: ID,
        units: 1,
        reason: 'waste',
        note: 'latas vencidas',
        clientIdempotencyKey: KEY,
      }),
  ],
  [
    'registerInscriptionPaymentAction',
    () => registerInscriptionPaymentAction({ teamId: ID, charges, clientIdempotencyKey: KEY }),
  ],
]

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(requireOperatorStaff).mockResolvedValue({
    ok: true,
    user: { staffUserId: 'staff-1' },
    tenant: { id: 'tenant-1' },
  } as never)
  vi.mocked(adminRateLimited).mockResolvedValue(null)
  vi.mocked(isFeatureEnabled).mockResolvedValue(true)
})

describe.each(ACTIONS)('%s', (_name, run) => {
  it('el rechazo por límite de pedidos va marcado', async () => {
    vi.mocked(adminRateLimited).mockResolvedValue('Esperá unos segundos.')
    expect(await run()).toEqual({
      success: false,
      error: 'Esperá unos segundos.',
      keyUnchecked: true,
    })
    expect(withTenantContext).not.toHaveBeenCalled()
  })

  it('el rechazo por rol o estado del plan va marcado', async () => {
    vi.mocked(requireOperatorStaff).mockResolvedValue({ ok: false, error: 'Solo lectura.' })
    expect(await run()).toEqual({ success: false, error: 'Solo lectura.', keyUnchecked: true })
    expect(withTenantContext).not.toHaveBeenCalled()
  })
})

it('el rechazo por Torneos apagado va marcado', async () => {
  vi.mocked(isFeatureEnabled).mockResolvedValue(false)
  const res = await registerInscriptionPaymentAction({
    teamId: ID,
    charges,
    clientIdempotencyKey: KEY,
  })
  expect(res).toMatchObject({ success: false, keyUnchecked: true })
})
