import { beforeEach, describe, expect, it, vi } from 'vitest'

// ENS-16: reconcileApprovedPaymentForBooking es el motor compartido entre el
// precheck de expiry y el rescate post-terminal del worker de reconcile —
// vive en su propio módulo (no en payment.service.ts, donde están
// lockMpEvent/dispatchPaymentInfo) para poder mockear esos dos en frontera de
// módulo real (ESM no permite interceptar llamadas internas dentro del mismo
// archivo).

vi.mock('@/shared/db/client', () => ({
  withTenantContext: vi.fn(),
}))
vi.mock('@/modules/whatsapp-bot/whatsapp-bot.notices', () => ({
  notifyWhatsappGuest: vi.fn(),
}))
vi.mock('@/modules/payments/payment.service', () => ({
  lockMpEvent: vi.fn(),
  dispatchPaymentInfo: vi.fn(),
  expireDepositLinks: vi.fn(),
}))

import type { Sql } from 'postgres'
import { withTenantContext } from '@/shared/db/client'
import {
  dispatchPaymentInfo,
  expireDepositLinks,
  lockMpEvent,
} from '@/modules/payments/payment.service'
import {
  reconcileApprovedPaymentForBooking,
  ReconcileProcessingError,
} from '@/modules/payments/mp-reconcile.service'
import { findOrphanCashflows } from '@/modules/payments/reconciliation.service'
import { depositCashFlowDescription } from '@/modules/bookings/booking.charges'

const mockWithTenantContext = withTenantContext as ReturnType<typeof vi.fn>
const mockLockMpEvent = lockMpEvent as ReturnType<typeof vi.fn>
const mockDispatchPaymentInfo = dispatchPaymentInfo as ReturnType<typeof vi.fn>

const BOOKING_ID = '11111111-1111-4111-8111-111111111111'
const TENANT_ID = 'tenant-1'

function mockTx() {
  mockWithTenantContext.mockImplementation((async (
    _id: string,
    cb: (t: never) => Promise<unknown>,
  ) => cb({} as never)) as never)
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('reconcileApprovedPaymentForBooking', () => {
  it('sin pago approved en MP → confirmed:false, ni siquiera abre tx', async () => {
    const gateway = {
      searchPaymentsByReference: vi.fn().mockResolvedValue([
        {
          mpPaymentId: 'p1',
          status: 'pending',
          amount: 100,
          externalReference: BOOKING_ID,
          paymentMethodId: 'x',
        },
      ]),
    }

    const result = await reconcileApprovedPaymentForBooking(
      BOOKING_ID,
      TENANT_ID,
      gateway as never,
      'test-source',
    )

    expect(result).toEqual({ confirmed: false, notificationIds: [] })
    expect(mockWithTenantContext).not.toHaveBeenCalled()
  })

  it('(d) pago approved en MP + won:true → llama dispatchPaymentInfo y devuelve confirmed:true', async () => {
    const approvedPayment = {
      mpPaymentId: 'mp-pay-1',
      status: 'approved',
      amount: 240000,
      externalReference: BOOKING_ID,
      paymentMethodId: 'account_money',
    }
    const gateway = {
      searchPaymentsByReference: vi.fn().mockResolvedValue([approvedPayment]),
    }
    mockTx()
    mockLockMpEvent.mockResolvedValue(true)
    mockDispatchPaymentInfo.mockResolvedValue({
      alreadyProcessed: false,
      result: 'confirmed',
      notificationIds: ['notif-1'],
      won: true,
    })

    const result = await reconcileApprovedPaymentForBooking(
      BOOKING_ID,
      TENANT_ID,
      gateway as never,
      'test-source',
    )

    expect(result).toEqual({ confirmed: true, notificationIds: ['notif-1'], refunded: false })
    expect(mockLockMpEvent).toHaveBeenCalledWith(
      expect.objectContaining({ mpEventId: 'reconcile-mp-pay-1' }),
      expect.anything(),
    )
    expect(mockDispatchPaymentInfo).toHaveBeenCalledWith(
      approvedPayment,
      TENANT_ID,
      expect.anything(),
    )
  })

  it('(e) lockMpEvent devuelve false → no reprocesa (dispatchPaymentInfo NO se llama)', async () => {
    const approvedPayment = {
      mpPaymentId: 'mp-pay-2',
      status: 'approved',
      amount: 240000,
      externalReference: BOOKING_ID,
      paymentMethodId: 'account_money',
    }
    const gateway = {
      searchPaymentsByReference: vi.fn().mockResolvedValue([approvedPayment]),
    }
    mockTx()
    mockLockMpEvent.mockResolvedValue(false)

    const result = await reconcileApprovedPaymentForBooking(
      BOOKING_ID,
      TENANT_ID,
      gateway as never,
      'test-source',
    )

    expect(result).toEqual({ confirmed: false, notificationIds: [] })
    expect(mockDispatchPaymentInfo).not.toHaveBeenCalled()
  })

  // R1-B (rechazo review): el lock fresco (o dispatchPaymentInfo sin tirar)
  // NO significa que ESTA corrida haya ganado la transición. Sobre un booking
  // ya post-terminal, transitionFromPendingPayment's guard hace won:false pero
  // el evento sintético `reconcile-<mpPaymentId>` puede ser la primera vez que
  // se ve → lock fresco. confirmed debe salir exclusivamente de won.
  it('(f) R1-B: lock fresco + dispatchPaymentInfo OK pero won:false (booking ya post-terminal) → confirmed:false', async () => {
    const approvedPayment = {
      mpPaymentId: 'mp-pay-3',
      status: 'approved',
      amount: 240000,
      externalReference: BOOKING_ID,
      paymentMethodId: 'account_money',
    }
    const gateway = {
      searchPaymentsByReference: vi.fn().mockResolvedValue([approvedPayment]),
    }
    mockTx()
    mockLockMpEvent.mockResolvedValue(true)
    mockDispatchPaymentInfo.mockResolvedValue({
      alreadyProcessed: false,
      result: 'confirmed',
      notificationIds: ['notif-late-payment'],
      won: false,
    })

    const result = await reconcileApprovedPaymentForBooking(
      BOOKING_ID,
      TENANT_ID,
      gateway as never,
      'test-source',
    )

    // `refunded:false` explícito: MP aprobó y el booking ya estaba terminal,
    // pero este caso NO preparó reembolso (lo hace `handleApproved`, mockeado
    // acá). Distinguirlo de `refunded:true` es todo el punto del campo.
    expect(result).toEqual({
      confirmed: false,
      notificationIds: ['notif-late-payment'],
      refunded: false,
    })
  })
})

// R1-A (rechazo review): separar fase SEARCH (consulta a MP) de fase PROCESS
// (tx local). Un error en SEARCH es "no sabemos si pagó" — el caller decide
// conservador. Un error en PROCESS ocurre CON el pago ya confirmado por MP —
// nunca puede confundirse con "no hay pago".
describe('reconcileApprovedPaymentForBooking — fases search vs process (R1-A)', () => {
  it('SEARCH falla (gateway.searchPaymentsByReference tira) → el error se propaga tal cual, sin abrir tx', async () => {
    const searchError = new Error('MP unreachable')
    const gateway = {
      searchPaymentsByReference: vi.fn().mockRejectedValue(searchError),
    }

    await expect(
      reconcileApprovedPaymentForBooking(BOOKING_ID, TENANT_ID, gateway as never, 'test-source'),
    ).rejects.toBe(searchError)
    expect(mockWithTenantContext).not.toHaveBeenCalled()
  })

  it('PROCESS falla (dispatchPaymentInfo tira DENTRO de la tx, con MP ya approved) → envuelve en ReconcileProcessingError, nunca confirmed:false silencioso', async () => {
    const approvedPayment = {
      mpPaymentId: 'mp-pay-4',
      status: 'approved',
      amount: 240000,
      externalReference: BOOKING_ID,
      paymentMethodId: 'account_money',
    }
    const gateway = {
      searchPaymentsByReference: vi.fn().mockResolvedValue([approvedPayment]),
    }
    mockTx()
    mockLockMpEvent.mockResolvedValue(true)
    const localError = new Error('recordDepositCashFlow: db down')
    mockDispatchPaymentInfo.mockRejectedValue(localError)

    const promise = reconcileApprovedPaymentForBooking(
      BOOKING_ID,
      TENANT_ID,
      gateway as never,
      'test-source',
    )

    await expect(promise).rejects.toBeInstanceOf(ReconcileProcessingError)
    await expect(promise).rejects.toMatchObject({ bookingId: BOOKING_ID, cause: localError })
  })
})

/**
 * Pago tardío (decisión del dueño 2026-08-19): MP aprobó cuando la reserva ya
 * estaba `expired`, así que `won` es false —y va a seguir siéndolo, `expired`
 * es terminal en las tres capas— pero SÍ pasó algo con la plata. Antes ese
 * caso era indistinguible de "MP no tenía nada": los dos devolvían
 * `confirmed:false` y el caller no tenía con qué contarlo ni loguearlo.
 */
describe('reconcileApprovedPaymentForBooking — pago tardío', () => {
  const APPROVED = {
    mpPaymentId: 'mp-late-1',
    status: 'approved',
    amount: 5000,
    externalReference: BOOKING_ID,
    paymentMethodId: 'account_money',
  }
  const PREPARED = { refundPaymentId: 'refund-row-1', refundAmount: 5000 }

  function gatewayWithApproved() {
    return { searchPaymentsByReference: vi.fn().mockResolvedValue([APPROVED]) }
  }

  it('won:false + devolución registrada → refunded:true, sin llamar a MercadoPago', async () => {
    mockTx()
    mockLockMpEvent.mockResolvedValue(true)
    mockDispatchPaymentInfo.mockResolvedValue({
      alreadyProcessed: false,
      result: 'confirmed',
      notificationIds: ['n1', 'n2'],
      won: false,
      preparedRefund: PREPARED,
    })

    const gateway = gatewayWithApproved()
    const result = await reconcileApprovedPaymentForBooking(
      BOOKING_ID,
      TENANT_ID,
      gateway as never,
      'reconcile-post-terminal',
    )

    expect(result).toEqual({ confirmed: false, notificationIds: ['n1', 'n2'], refunded: true })
    // `refunded` significa "quedó anotado que hay que devolver", no "la plata
    // volvió": el reembolso automático se eliminó y el gateway solo se usa para
    // buscar el pago. Lo único que se le pidió fue esa búsqueda.
    expect(Object.keys(gateway)).toEqual(['searchPaymentsByReference'])
  })

  it('seña duplicada sobre reserva confirmada → refunded:false (no se le dice al jugador que perdió el turno)', async () => {
    mockTx()
    mockLockMpEvent.mockResolvedValue(true)
    mockDispatchPaymentInfo.mockResolvedValue({
      alreadyProcessed: false,
      result: 'confirmed',
      notificationIds: ['n1'],
      won: false,
      preparedRefund: PREPARED,
      duplicate: true,
    })

    const result = await reconcileApprovedPaymentForBooking(
      BOOKING_ID,
      TENANT_ID,
      gatewayWithApproved() as never,
      'expiry-precheck',
    )

    expect(result.refunded).toBe(false)
    expect(expireDepositLinks).toHaveBeenCalledWith(BOOKING_ID, TENANT_ID, expect.anything())
  })

  it('sin devolución registrada, refunded:false', async () => {
    mockTx()
    mockLockMpEvent.mockResolvedValue(true)
    mockDispatchPaymentInfo.mockResolvedValue({
      alreadyProcessed: false,
      result: 'confirmed',
      notificationIds: [],
      won: true,
    })

    const result = await reconcileApprovedPaymentForBooking(
      BOOKING_ID,
      TENANT_ID,
      gatewayWithApproved() as never,
      'expiry-precheck',
    )

    expect(result).toEqual({ confirmed: true, notificationIds: [], refunded: false })
  })

  it('evento ya procesado (lock no fresco) → no reporta nada', async () => {
    mockTx()
    mockLockMpEvent.mockResolvedValue(false)

    const result = await reconcileApprovedPaymentForBooking(
      BOOKING_ID,
      TENANT_ID,
      gatewayWithApproved() as never,
      'reconcile-post-terminal',
    )

    expect(result).toEqual({ confirmed: false, notificationIds: [] })
    expect(mockDispatchPaymentInfo).not.toHaveBeenCalled()
  })
})

/**
 * Hallazgo 🟡9 (auditoría tanda 319-324): `method='mercadopago'` en
 * `cash_flows` no implica Checkout Pro — un cobro de mostrador (QR/transfer.
 * de MP cobrado en persona) usa el mismo method pero jamás genera fila en
 * `payments`. El discriminante es la description exacta que arma
 * `depositCashFlowDescription`: sólo ESE texto identifica el reflejo online
 * de una seña que sí tiene que tener respaldo.
 *
 * `findOrphanCashflows` hace UNA sola query — el fake `sql` de acá simula la
 * fila que ya salió filtrada de la DB (method/category/booking_id/NOT EXISTS
 * ya aplicados por el WHERE real) y el test verifica el filtro por
 * description que corre después, en JS.
 */
describe('findOrphanCashflows (INV9) — discriminante por description', () => {
  const TENANT_ID = 'tenant-inv9'
  const BOOKING_ID = '22222222-2222-4222-8222-222222222222'

  function fakeSql(rows: unknown[]): Sql {
    return (async () => rows) as unknown as Sql
  }

  it('cobro de mostrador (método mixto, ej. QR de MP cobrado a mano) → NO se marca huérfano', async () => {
    const sql = fakeSql([
      {
        id: 'cf-mostrador-1',
        tenantId: TENANT_ID,
        bookingId: BOOKING_ID,
        amount: 80000,
        // Descripción real de completeAndChargeBookingAction/addBookingChargeAction
        // (reservas/actions.ts) para un cobro partido en varias líneas.
        description: 'Cobro de turno (2/3)',
      },
    ])

    const findings = await findOrphanCashflows(sql)

    expect(findings).toEqual([])
  })

  it('cobro de deuda atrasada por mostrador vía MP → tampoco se marca huérfano', async () => {
    const sql = fakeSql([
      {
        id: 'cf-deuda-1',
        tenantId: TENANT_ID,
        bookingId: BOOKING_ID,
        amount: 50000,
        // Descripción real de chargeDebtAction (caja/deudas/actions.ts).
        description: 'Cobro de deuda atrasada',
      },
    ])

    const findings = await findOrphanCashflows(sql)

    expect(findings).toEqual([])
  })

  it('reflejo de seña online (Checkout Pro) sin payment approved detrás → SÍ se marca huérfano', async () => {
    const sql = fakeSql([
      {
        id: 'cf-online-1',
        tenantId: TENANT_ID,
        bookingId: BOOKING_ID,
        amount: 240000,
        description: depositCashFlowDescription(BOOKING_ID),
      },
    ])

    const findings = await findOrphanCashflows(sql)

    expect(findings).toEqual([
      {
        invariant: 'inv9_orphan_cashflow',
        tenantId: TENANT_ID,
        resourceType: 'cash_flow',
        resourceId: 'cf-online-1',
        metadata: { bookingId: BOOKING_ID, amount: 240000 },
      },
    ])
  })

  it('mezcla: cobro de mostrador + reflejo online huérfano → sólo el segundo aparece', async () => {
    const otherBookingId = '33333333-3333-4333-8333-333333333333'
    const sql = fakeSql([
      {
        id: 'cf-mostrador-2',
        tenantId: TENANT_ID,
        bookingId: BOOKING_ID,
        amount: 30000,
        description: 'Cobro de turno',
      },
      {
        id: 'cf-online-2',
        tenantId: TENANT_ID,
        bookingId: otherBookingId,
        amount: 100000,
        description: depositCashFlowDescription(otherBookingId),
      },
    ])

    const findings = await findOrphanCashflows(sql)

    expect(findings).toHaveLength(1)
    expect(findings[0]).toMatchObject({ resourceId: 'cf-online-2', tenantId: TENANT_ID })
  })
})
