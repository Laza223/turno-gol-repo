import { beforeEach, describe, expect, it, vi } from 'vitest'

// El servicio detrás de `createBookingAndCheckout` y `retryDepositPaymentAction`: devuelve un
// resultado tipado (sin redirect, cookies ni FormData) y llama a MercadoPago siempre FUERA de la
// transacción de la reserva. Los redirects de la web los cubren `reservar-intent-actions` y
// `retry-deposit-action`; acá se mira lo que el servicio le dice a cualquier llamador.

const {
  tenantRow,
  inTx,
  createOnlineBooking,
  createDepositPayment,
  findOwnLiveBookingOrNull,
  resolveTenantGateway,
  execute,
  funnel,
  captureMessage,
  getPlayerLastName,
  updatePlayerName,
} = vi.hoisted(() => ({
  tenantRow: { current: undefined as unknown },
  // Vale `true` mientras corre el callback de `withPlayerContext`: la reserva se está escribiendo.
  inTx: { current: false },
  createOnlineBooking: vi.fn(),
  createDepositPayment: vi.fn(),
  findOwnLiveBookingOrNull: vi.fn(),
  resolveTenantGateway: vi.fn(() => ({ gateway: true })),
  execute: vi.fn(),
  funnel: vi.fn(),
  captureMessage: vi.fn(),
  getPlayerLastName: vi.fn(async () => 'Pérez' as string | null),
  updatePlayerName: vi.fn(async () => true),
}))

vi.mock('@/shared/db/client', () => ({
  getDb: () => ({
    select: () => ({ from: () => ({ where: () => ({ limit: async () => [tenantRow.current] }) }) }),
  }),
  withPlayerContext: async (_playerId: string, run: (tx: unknown) => unknown) => {
    inTx.current = true
    try {
      return await run({ execute })
    } finally {
      inTx.current = false
    }
  },
  withTenantContext: vi.fn(),
}))
vi.mock('@/modules/bookings/booking.service', () => ({ createOnlineBooking }))
vi.mock('@/modules/bookings/booking.own-lookup', () => ({ findOwnLiveBookingOrNull }))
vi.mock('@/modules/payments/payment.service', () => ({ createDepositPayment }))
vi.mock('@/modules/payments/mp-oauth', () => ({ resolveTenantGateway }))
vi.mock('@/shared/observability', () => ({ track: { funnel } }))
vi.mock('@/lib/sentry', () => ({ captureMessage }))
vi.mock('@/modules/players/player-name', async (importOriginal) => ({
  ...(await importOriginal<typeof PlayerName>()),
  getPlayerLastName,
  updatePlayerName,
}))

import {
  createBookingWithCheckout,
  retryDepositCheckout,
  type CreateBookingCheckoutInput,
} from '@/modules/bookings/booking.checkout'
import {
  BookingDateOutOfRangeError,
  BookingValidationError,
  CourtOfflineError,
  OnlineBookingNotAvailableError,
  PlayerBannedError,
  SlotTakenError,
  TooManyActiveHoldsError,
} from '@/modules/bookings/booking.errors'
import { HOLD_TTL_SECONDS } from '@/lib/booking/hold'
import type * as PlayerName from '@/modules/players/player-name'
import { signCookieBookingIntent } from '@/shared/security/booking-intent'

const COURT = '2f6c0f6e-1a3b-4c5d-8e9f-0a1b2c3d4e5f'

const tenant = (over: Record<string, unknown> = {}, settings: Record<string, unknown> = {}) => ({
  id: 't1',
  status: 'active',
  mpAccessToken: 'token-del-complejo',
  mpDisconnectedAt: null,
  settings: {
    requires_deposit: false,
    deposit_percentage: 0,
    accepts_cash: true,
    accepts_transfer: true,
    booking_advance_days: 6,
    ...settings,
  },
  ...over,
})

const input = (over: Partial<CreateBookingCheckoutInput> = {}): CreateBookingCheckoutInput => ({
  slug: 'club-x',
  playerId: 'p1',
  playerEmail: 'tomas@example.com',
  courtId: COURT,
  date: '2099-01-02',
  timeStart: '21:00',
  durationMinutes: 60,
  pay: 'transfer',
  nameInput: { firstName: '', lastName: '', phone: undefined },
  appUrl: 'https://app.test',
  ...over,
})

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubEnv('IMPERSONATION_COOKIE_SECRET', 'test-secret-at-least-16-chars-long')
  tenantRow.current = tenant()
  inTx.current = false
  getPlayerLastName.mockResolvedValue('Pérez')
  updatePlayerName.mockResolvedValue(true)
  createOnlineBooking.mockResolvedValue({ id: 'b1', status: 'confirmed' })
  createDepositPayment.mockResolvedValue({ initPoint: 'https://mp.test/pagar' })
  findOwnLiveBookingOrNull.mockResolvedValue(null)
})

describe('createBookingWithCheckout — resultados', () => {
  it('sin seña: reserva confirmada, sin tocar MercadoPago', async () => {
    const r = await createBookingWithCheckout(input())
    expect(r).toEqual({ ok: true, kind: 'confirmed', bookingId: 'b1' })
    expect(createDepositPayment).not.toHaveBeenCalled()
    // El método presencial elegido viaja a la reserva.
    expect(createOnlineBooking.mock.calls[0]![1]).toMatchObject({
      playerId: 'p1',
      timeStart: '21:00',
      timeEnd: '22:00',
      paymentMethod: 'transfer',
    })
  })

  it('el turno que termina a medianoche se guarda como 24:00', async () => {
    await createBookingWithCheckout(input({ timeStart: '23:00' }))
    expect(createOnlineBooking.mock.calls[0]![1]).toMatchObject({ timeEnd: '24:00' })
  })

  it('el método presencial no se manda si el complejo no lo acepta', async () => {
    tenantRow.current = tenant({}, { accepts_transfer: false })
    await createBookingWithCheckout(input({ pay: 'transfer' }))
    expect(createOnlineBooking.mock.calls[0]![1]).not.toHaveProperty('paymentMethod')
  })

  it('con seña: abre el checkout y reenvía las returnUrls que se le pasan', async () => {
    tenantRow.current = tenant({}, { requires_deposit: true, deposit_percentage: 30 })
    createOnlineBooking.mockResolvedValue({ id: 'b2', status: 'pending_payment' })
    const returnUrls = { success: 'app://ok', failure: 'app://mal', pending: 'app://espera' }

    const r = await createBookingWithCheckout(input({ pay: 'mercadopago', returnUrls }))

    expect(r).toEqual({
      ok: true,
      kind: 'checkout',
      bookingId: 'b2',
      initPoint: 'https://mp.test/pagar',
    })
    expect(resolveTenantGateway).toHaveBeenCalledWith('t1', 'token-del-complejo')
    expect(createDepositPayment).toHaveBeenCalledWith(
      'b2',
      { gateway: true },
      't1',
      'https://app.test',
      returnUrls,
    )
  })

  it('MercadoPago se llama DESPUÉS de commitear la reserva, nunca adentro de la transacción', async () => {
    tenantRow.current = tenant({}, { requires_deposit: true, deposit_percentage: 30 })
    createOnlineBooking.mockResolvedValue({ id: 'b2', status: 'pending_payment' })
    let txOpenDuringMp: boolean | null = null
    createDepositPayment.mockImplementation(async () => {
      txOpenDuringMp = inTx.current
      return { initPoint: 'x' }
    })

    await createBookingWithCheckout(input({ pay: 'mercadopago' }))

    expect(txOpenDuringMp).toBe(false)
  })

  it('seña pedida sin MercadoPago conectado: se confirma sin seña y se reporta el complejo', async () => {
    tenantRow.current = tenant(
      { mpAccessToken: null },
      { requires_deposit: true, deposit_percentage: 30 },
    )

    const r = await createBookingWithCheckout(input())

    expect(r).toEqual({ ok: true, kind: 'confirmed', bookingId: 'b1' })
    expect(createOnlineBooking.mock.calls[0]![1]).toMatchObject({ requiresDeposit: false })
    expect(captureMessage).toHaveBeenCalledWith(
      'checkout: requires_deposit sin MercadoPago conectado',
      'warning',
    )
    expect(createDepositPayment).not.toHaveBeenCalled()
  })

  it('con MercadoPago marcado como desconectado: igual sin seña, y sin reporte (el dueño ya tiene el aviso)', async () => {
    tenantRow.current = tenant(
      { mpDisconnectedAt: new Date() },
      { requires_deposit: true, deposit_percentage: 30 },
    )
    await createBookingWithCheckout(input())
    expect(createOnlineBooking.mock.calls[0]![1]).toMatchObject({ requiresDeposit: false })
    expect(captureMessage).not.toHaveBeenCalled()
  })

  it('reserva pendiente y sin token de MercadoPago: queda en espera, sin checkout', async () => {
    tenantRow.current = tenant({ mpAccessToken: null })
    createOnlineBooking.mockResolvedValue({ id: 'b3', status: 'pending_payment' })
    expect(await createBookingWithCheckout(input())).toEqual({
      ok: true,
      kind: 'pending',
      bookingId: 'b3',
    })
    expect(createDepositPayment).not.toHaveBeenCalled()
  })
})

describe('createBookingWithCheckout — rechazos', () => {
  it('complejo inexistente', async () => {
    tenantRow.current = undefined
    expect(await createBookingWithCheckout(input())).toEqual({
      ok: false,
      reason: 'tenant_not_found',
    })
    expect(createOnlineBooking).not.toHaveBeenCalled()
  })

  it('complejo sin reservas online (prueba vencida)', async () => {
    tenantRow.current = tenant({ status: 'trial_expired' })
    expect(await createBookingWithCheckout(input())).toEqual({
      ok: false,
      reason: 'online_booking_closed',
    })
    expect(createOnlineBooking).not.toHaveBeenCalled()
  })

  describe('nombre obligatorio (el jugador todavía no tiene apellido)', () => {
    beforeEach(() => {
      getPlayerLastName.mockResolvedValue(null)
    })

    it('sin nombre válido no reserva', async () => {
      expect(await createBookingWithCheckout(input())).toEqual({
        ok: false,
        reason: 'name_invalid',
      })
      expect(createOnlineBooking).not.toHaveBeenCalled()
      expect(updatePlayerName).not.toHaveBeenCalled()
    })

    it('teléfono mal escrito', async () => {
      const r = await createBookingWithCheckout(
        input({ nameInput: { firstName: 'Tomás', lastName: 'Pérez', phone: '12' } }),
      )
      expect(r).toEqual({ ok: false, reason: 'phone_invalid' })
      expect(createOnlineBooking).not.toHaveBeenCalled()
    })

    it('con nombre válido lo guarda y reserva', async () => {
      const r = await createBookingWithCheckout(
        input({ nameInput: { firstName: 'Tomás', lastName: 'Pérez', phone: undefined } }),
      )
      expect(r.ok).toBe(true)
      expect(updatePlayerName).toHaveBeenCalledWith('p1', {
        firstName: 'Tomás',
        lastName: 'Pérez',
        phone: null,
      })
    })

    it('si no se pudo guardar el nombre, no reserva', async () => {
      updatePlayerName.mockResolvedValue(false)
      const r = await createBookingWithCheckout(
        input({ nameInput: { firstName: 'Tomás', lastName: 'Pérez', phone: undefined } }),
      )
      expect(r).toEqual({ ok: false, reason: 'name_not_saved' })
      expect(createOnlineBooking).not.toHaveBeenCalled()
    })
  })

  it.each([
    ['BookingValidationError', () => new BookingValidationError('x'), 'unavailable'],
    ['CourtOfflineError', () => new CourtOfflineError('c'), 'unavailable'],
    ['TooManyActiveHoldsError', () => new TooManyActiveHoldsError('p1', 't1', 3), 'too_many_holds'],
    [
      'OnlineBookingNotAvailableError',
      () => new OnlineBookingNotAvailableError('t1'),
      'online_booking_closed',
    ],
  ] as const)('%s → %s', async (_n, make, reason) => {
    createOnlineBooking.mockRejectedValue(make())
    expect(await createBookingWithCheckout(input())).toEqual({ ok: false, reason })
  })

  it.each([
    ['lead_time', 'too_soon'],
    ['advance_exceeded', 'date_out_of_range'],
  ] as const)('fecha fuera de rango (%s) → %s', async (why, reason) => {
    createOnlineBooking.mockRejectedValue(new BookingDateOutOfRangeError(why, '2099-01-01'))
    expect(await createBookingWithCheckout(input())).toEqual({ ok: false, reason })
  })

  it('jugador baneado: devuelve hasta cuándo, sin el motivo', async () => {
    const until = new Date('2099-03-01T00:00:00Z')
    createOnlineBooking.mockRejectedValue(new PlayerBannedError('p1', 't1', false, 'motivo', until))
    expect(await createBookingWithCheckout(input())).toEqual({ ok: false, reason: 'banned', until })
  })

  it('baneo sin fecha de fin', async () => {
    createOnlineBooking.mockRejectedValue(new PlayerBannedError('p1', 't1', true))
    expect(await createBookingWithCheckout(input())).toEqual({
      ok: false,
      reason: 'banned',
      until: null,
    })
  })

  it('un error inesperado se propaga: no se esconde detrás de un resultado', async () => {
    createOnlineBooking.mockRejectedValue(new Error('se cayó la base'))
    await expect(createBookingWithCheckout(input())).rejects.toThrow('se cayó la base')
  })

  it('un fallo de MercadoPago se propaga (la reserva ya quedó commiteada)', async () => {
    tenantRow.current = tenant({}, { requires_deposit: true, deposit_percentage: 30 })
    createOnlineBooking.mockResolvedValue({ id: 'b2', status: 'pending_payment' })
    createDepositPayment.mockRejectedValue(new Error('MP 500'))
    await expect(createBookingWithCheckout(input({ pay: 'mercadopago' }))).rejects.toThrow('MP 500')
  })
})

describe('createBookingWithCheckout — turno ocupado', () => {
  beforeEach(() => {
    createOnlineBooking.mockRejectedValue(new SlotTakenError())
  })

  it('si el turno es del propio jugador devuelve SU reserva (doble envío o recarga)', async () => {
    findOwnLiveBookingOrNull.mockResolvedValue({ id: 'mia', status: 'pending_payment' })
    expect(await createBookingWithCheckout(input())).toEqual({
      ok: true,
      kind: 'own_booking',
      bookingId: 'mia',
      status: 'pending_payment',
    })
    expect(findOwnLiveBookingOrNull).toHaveBeenCalledWith('p1', {
      courtId: COURT,
      date: '2099-01-02',
      timeStart: '21:00',
    })
  })

  it('si es de otra persona: slot_taken, sin marcar el regreso', async () => {
    expect(await createBookingWithCheckout(input())).toEqual({
      ok: false,
      reason: 'slot_taken',
      takenOnReturn: false,
    })
  })

  it('con un vínculo válido de confirmación, avisa que se ocupó mientras entraba', async () => {
    const spend = vi.fn()
    const r = await createBookingWithCheckout(
      input({
        intent: {
          linkToken: null,
          cookieToken: signCookieBookingIntent({
            slug: 'club-x',
            court: COURT,
            date: '2099-01-02',
            time: '21:00',
            dur: 60,
            pay: 'transfer',
          }),
          fieldPresent: true,
          spendIntentCookie: spend,
        },
      }),
    )
    expect(r).toEqual({ ok: false, reason: 'slot_taken', takenOnReturn: true })
    expect(spend).toHaveBeenCalledTimes(1)
  })
})

describe('createBookingWithCheckout — vínculo de intención', () => {
  const intent = (over: Partial<NonNullable<CreateBookingCheckoutInput['intent']>> = {}) => ({
    linkToken: null,
    cookieToken: null,
    fieldPresent: false,
    spendIntentCookie: vi.fn(),
    ...over,
  })

  it('sin `intent` no se cuenta nada', async () => {
    await createBookingWithCheckout(input())
    expect(funnel).not.toHaveBeenCalled()
  })

  it('auto-envío con seña: no crea nada, gasta la cookie y lo deja registrado', async () => {
    tenantRow.current = tenant({}, { requires_deposit: true, deposit_percentage: 30 })
    const i = intent({ fieldPresent: true, cookieToken: 'cualquiera' })

    const r = await createBookingWithCheckout(input({ pay: 'mercadopago', intent: i }))

    expect(r).toEqual({ ok: false, reason: 'intent_with_deposit' })
    expect(createOnlineBooking).not.toHaveBeenCalled()
    expect(i.spendIntentCookie).toHaveBeenCalledTimes(1)
    expect(funnel).toHaveBeenCalledWith('checkout.intent_degraded', {
      tenantId: 't1',
      reason: 'deposit',
    })
  })

  it('sin cookie no hay nada que gastar', async () => {
    const i = intent({ linkToken: 'basura' })
    await createBookingWithCheckout(input({ intent: i }))
    expect(i.spendIntentCookie).not.toHaveBeenCalled()
  })

  it('un vínculo inválido deja la señal y sigue como envío manual', async () => {
    const i = intent({ linkToken: 'basura', fieldPresent: true })
    const r = await createBookingWithCheckout(input({ intent: i }))
    expect(r.ok).toBe(true)
    expect(funnel).toHaveBeenCalledTimes(1)
    expect(funnel.mock.calls[0]![0]).toBe('checkout.intent_degraded')
  })

  it('el vínculo por cookie, válido y sin seña, confirma y gasta la cookie ANTES de crear la reserva', async () => {
    const order: string[] = []
    const i = intent({
      cookieToken: signCookieBookingIntent({
        slug: 'club-x',
        court: COURT,
        date: '2099-01-02',
        time: '21:00',
        dur: 60,
        pay: 'transfer',
      }),
      fieldPresent: true,
      spendIntentCookie: vi.fn(() => order.push('cookie')),
    })
    createOnlineBooking.mockImplementation(async () => {
      order.push('reserva')
      return { id: 'b1', status: 'confirmed' }
    })

    await createBookingWithCheckout(input({ intent: i }))

    expect(order).toEqual(['cookie', 'reserva'])
    expect(funnel).toHaveBeenCalledWith('checkout.intent_confirmed', { tenantId: 't1' })
  })
})

describe('retryDepositCheckout', () => {
  const BOOKING = '11111111-2222-4333-8444-555555555555'
  const pendingWith = (secondsLeft: number, over: Record<string, unknown> = {}) =>
    execute.mockResolvedValue([
      {
        status: 'pending_payment',
        playerId: 'p1',
        tenantId: 't1',
        createdAt: new Date(Date.now() - (HOLD_TTL_SECONDS - secondsLeft) * 1000).toISOString(),
        ...over,
      },
    ])
  const run = () =>
    retryDepositCheckout({ bookingId: BOOKING, playerId: 'p1', appUrl: 'https://app.test' })

  it('con hold de sobra devuelve el initPoint, con las returnUrls si hay', async () => {
    pendingWith(300)
    const returnUrls = { success: 'a', failure: 'b', pending: 'c' }
    const r = await retryDepositCheckout({
      bookingId: BOOKING,
      playerId: 'p1',
      appUrl: 'https://app.test',
      returnUrls,
    })
    expect(r).toEqual({ ok: true, initPoint: 'https://mp.test/pagar' })
    expect(createDepositPayment).toHaveBeenCalledWith(
      BOOKING,
      { gateway: true },
      't1',
      'https://app.test',
      returnUrls,
    )
  })

  it('MercadoPago se llama fuera de la transacción', async () => {
    pendingWith(300)
    let txOpen: boolean | null = null
    createDepositPayment.mockImplementation(async () => {
      txOpen = inTx.current
      return { initPoint: 'x' }
    })
    await run()
    expect(txOpen).toBe(false)
  })

  it('reserva inexistente o ajena: la misma respuesta, sin abrir preferencia', async () => {
    execute.mockResolvedValue([])
    expect(await run()).toEqual({ ok: false, reason: 'not_found' })
    pendingWith(300, { playerId: 'otro' })
    expect(await run()).toEqual({ ok: false, reason: 'not_found' })
    expect(createDepositPayment).not.toHaveBeenCalled()
  })

  it('ya no está pendiente (llegó el webhook)', async () => {
    pendingWith(300, { status: 'confirmed' })
    expect(await run()).toEqual({ ok: false, reason: 'already_resolved' })
    expect(createDepositPayment).not.toHaveBeenCalled()
  })

  it.each([90, 30, 0])('con %i s de hold no abre preferencia', async (secondsLeft) => {
    pendingWith(secondsLeft)
    expect(await run()).toEqual({ ok: false, reason: 'hold_expiring' })
    expect(createDepositPayment).not.toHaveBeenCalled()
  })

  it.each([
    ['sin token', { mpAccessToken: null, mpDisconnectedAt: null }],
    ['con MercadoPago desconectado', { mpAccessToken: 'tok', mpDisconnectedAt: new Date() }],
  ])('%s: no abre preferencia', async (_n, row) => {
    pendingWith(300)
    tenantRow.current = row
    expect(await run()).toEqual({ ok: false, reason: 'mp_unavailable' })
    expect(createDepositPayment).not.toHaveBeenCalled()
  })
})
