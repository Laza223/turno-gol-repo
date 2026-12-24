import { beforeEach, describe, expect, it, vi } from 'vitest'

// R1-B barrido de clase (extensión del contrato de M1): handleMpWebhookJob
// gateaba `confirmedBookingId` en `depositOutcome.result === 'confirmed'` —
// ese campo dice que MP aprobó el PAGO, no que transitionFromPendingPayment
// haya ganado la transición del booking (`won`). Sobre un booking ya
// post-terminal (webhook que llega tarde, después de que `booking.expiry.ts`
// ya lo expiró) eso avisaba una reserva confirmada que no existe, además del
// email admin_late_payment correcto. Hoy el aviso que cuelga de ese gate es el
// "seña acreditada" al jugador del bot de WhatsApp.

const h = vi.hoisted(() => ({
  getDb: vi.fn(),
  withTenantContext: vi.fn(),
}))

vi.mock('@/shared/db/client', () => ({
  getDb: h.getDb,
  withTenantContext: h.withTenantContext,
}))
vi.mock('@/modules/payments/mp-oauth', () => ({
  resolveTenantGateway: vi.fn(),
}))
vi.mock('@/modules/payments/payment.service', () => ({
  dispatchPaymentInfo: vi.fn(),
  lockMpEvent: vi.fn(),
  expireDepositLinks: vi.fn(),
}))
vi.mock('@/modules/billing/dunning.service', () => ({
  onPaymentApproved: vi.fn(),
  onPaymentRejected: vi.fn(),
}))
vi.mock('@/modules/billing/billing.service', () => ({
  handleUpgradeApproved: vi.fn(),
}))
vi.mock('@/modules/billing/billing.gateway', () => ({
  getBillingGateway: vi.fn(),
}))
vi.mock('@/modules/notifications/notification.service', () => ({
  dispatchEmail: vi.fn(),
}))
vi.mock('@/modules/whatsapp-bot/whatsapp-bot.notices', () => ({
  notifyWhatsappGuest: vi.fn(),
}))
vi.mock('@/shared/observability', () => ({
  track: { webhook: vi.fn(), payment: vi.fn() },
}))

import { resolveTenantGateway } from '@/modules/payments/mp-oauth'
import {
  dispatchPaymentInfo,
  expireDepositLinks,
  lockMpEvent,
} from '@/modules/payments/payment.service'
import { dispatchEmail } from '@/modules/notifications/notification.service'
import { notifyWhatsappGuest } from '@/modules/whatsapp-bot/whatsapp-bot.notices'
import { handleMpWebhookJob, type MpWebhookJob } from '@/modules/payments/mp-webhook.handler'

const mockResolveGateway = resolveTenantGateway as ReturnType<typeof vi.fn>
const mockLockMpEvent = lockMpEvent as ReturnType<typeof vi.fn>
const mockDispatchPaymentInfo = dispatchPaymentInfo as ReturnType<typeof vi.fn>
const mockDispatchEmail = dispatchEmail as ReturnType<typeof vi.fn>
const mockNotifyGuest = notifyWhatsappGuest as ReturnType<typeof vi.fn>

const TENANT_ID = 'tenant-1'
const BOOKING_ID = 'booking-1'

/** Chain mínima para `getDb().select({...}).from(tenants).where(...).limit(1)`.
 * `execute` cubre el pre-check de duplicados (F2): `[]` = evento no visto,
 * el handler sigue por el camino normal que estos tests ejercitan. */
function makeDbChain(rows: unknown[]) {
  const chain = {
    select: () => chain,
    from: () => chain,
    where: () => chain,
    limit: () => Promise.resolve(rows),
    execute: () => Promise.resolve([]),
  }
  return chain
}

/** withTenantContext corre el callback con un tx cuyo único `execute()` (el
 * SELECT tenant_id de la reserva, para el cross-check) devuelve `bookingRows`. */
function mockTx(bookingRows: unknown[]) {
  const execute = vi.fn().mockResolvedValue(bookingRows)
  h.withTenantContext.mockImplementation((async (
    _id: string,
    cb: (t: unknown) => Promise<unknown>,
  ) => cb({ execute })) as never)
}

const baseJob: MpWebhookJob = {
  tenantId: TENANT_ID,
  mpEventId: 'evt-1',
  eventType: 'payment',
  mpPaymentId: 'mp-1',
  rawPayload: {},
}

const approvedInfo = {
  mpPaymentId: 'mp-1',
  status: 'approved' as const,
  amount: 1000,
  externalReference: BOOKING_ID,
  paymentMethodId: 'account_money',
}

beforeEach(() => {
  vi.clearAllMocks()
  h.getDb.mockReturnValue(makeDbChain([{ id: TENANT_ID, mpAccessToken: 'encrypted-tok' }]))
  mockResolveGateway.mockReturnValue({ getPaymentStatus: vi.fn().mockResolvedValue(approvedInfo) })
  mockLockMpEvent.mockResolvedValue(true)
  mockTx([{ tenant_id: TENANT_ID }])
})

describe('handleMpWebhookJob — booking deposit, gate del aviso "seña acreditada" (R1-B barrido de clase)', () => {
  it('won:true → avisa al jugador además de los emails encolados', async () => {
    mockDispatchPaymentInfo.mockResolvedValue({
      alreadyProcessed: false,
      result: 'confirmed',
      notificationIds: ['notif-1'],
      won: true,
    })

    await handleMpWebhookJob(baseJob)

    expect(mockDispatchEmail).toHaveBeenCalledWith('notif-1')
    expect(mockNotifyGuest).toHaveBeenCalledWith(TENANT_ID, BOOKING_ID, 'deposit_confirmed')
    // Primera seña aprobada: el link se corta.
    expect(expireDepositLinks).toHaveBeenCalledWith(BOOKING_ID, TENANT_ID, expect.anything())
  })

  it('seña pagada dos veces → corta el link y avisa al invitado del bot', async () => {
    mockDispatchPaymentInfo.mockResolvedValue({
      alreadyProcessed: false,
      result: 'confirmed',
      notificationIds: [],
      won: false,
      duplicate: true,
    })

    await handleMpWebhookJob(baseJob)

    expect(expireDepositLinks).toHaveBeenCalledWith(BOOKING_ID, TENANT_ID, expect.anything())
    expect(mockNotifyGuest).toHaveBeenCalledWith(TENANT_ID, BOOKING_ID, 'duplicate_payment')
  })

  it('won:false (pago tardío sobre booking ya post-terminal) → NO avisa "seña acreditada", pero SÍ el email admin_late_payment', async () => {
    mockDispatchPaymentInfo.mockResolvedValue({
      alreadyProcessed: false,
      result: 'confirmed',
      notificationIds: ['notif-late-payment'],
      won: false,
    })

    await handleMpWebhookJob(baseJob)

    expect(mockDispatchEmail).toHaveBeenCalledWith('notif-late-payment')
    expect(mockNotifyGuest).not.toHaveBeenCalled()
  })
})
