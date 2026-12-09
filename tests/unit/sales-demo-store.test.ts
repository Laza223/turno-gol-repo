import { describe, expect, it, vi } from 'vitest'
import type { CourtPricingData } from '@/modules/courts/court.types'
import { DEMO_UNSUPPORTED } from '@/modules/sales-demo/demo-engine'
import { buildDemoActions } from '@/modules/sales-demo/demo-actions'
import { demoConfigFromDraft } from '@/modules/sales-demo/demo-config'
import { createDemoStore } from '@/modules/sales-demo/demo-store'
import { cashFlowList, catalog, daySummary, gridBookings } from '@/modules/sales-demo/demo-views'
import type { DemoConfig } from '@/modules/sales-demo/demo.types'
import type { CourtRow } from '@/modules/courts/court.types'
import type { TenantRow } from '@/modules/tenants/tenant.types'

/**
 * El almacén de la demo y las acciones que reciben las pantallas reales: misma
 * forma que las Server Actions, sin red. Hora fija (jueves 4/12/2026 22:30 ART).
 */

const NOW = Date.parse('2026-12-04T22:30:00-03:00')
const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']
const PRICING: CourtPricingData = {
  rules: [{ days: DAYS, from: '00:00', to: '00:00', price: 4_000_000 }],
}
const hours = { open: '08:00', close: '00:00' }
const C1 = 'c0000000-0000-4000-8000-000000000001'

const config: DemoConfig = {
  name: 'La Canchita',
  slug: 'la-canchita',
  address: 'Calle 1 123',
  city: 'Rosario',
  province: 'Santa Fe',
  openingHours: {
    mon: hours,
    tue: hours,
    wed: hours,
    thu: hours,
    fri: hours,
    sat: hours,
    sun: hours,
  },
  closesNextDay: false,
  courts: [
    { id: C1, name: 'Cancha 1', format: 5, pricing: PRICING },
    { id: 'c0000000-0000-4000-8000-000000000002', name: 'Cancha 2', format: 5, pricing: PRICING },
  ],
  canteenEnabled: true,
}

function setup() {
  let now = NOW
  const store = createDemoStore(config, () => now)
  return { store, actions: buildDemoActions(store), tick: (ms: number) => (now += ms) }
}

describe('almacén de la demo', () => {
  it('avisa a quien escucha solo cuando el estado cambia, y reiniciar vuelve a la noche de ejemplo', async () => {
    const { store, actions } = setup()
    const listener = vi.fn()
    store.subscribe(listener)
    const initial = store.getSnapshot()

    const failed = await actions.createBooking({ courtId: 'nada', date: '2026-12-05' })
    expect(failed.success).toBe(false)
    expect(listener).not.toHaveBeenCalled()
    expect(store.getSnapshot()).toBe(initial)

    const made = await actions.createBooking({
      courtId: C1,
      date: '2026-12-05',
      timeStart: '10:00',
      timeEnd: '11:00',
      type: 'spontaneous',
      guestName: 'Juan',
    })
    expect(made).toMatchObject({
      success: true,
      booking: { courtId: C1, priceSnapshot: 4_000_000 },
    })
    expect(listener).toHaveBeenCalledTimes(1)
    expect(gridBookings(store.getSnapshot(), '2026-12-05')).toHaveLength(1)

    store.reset()
    expect(listener).toHaveBeenCalledTimes(2)
    expect(gridBookings(store.getSnapshot(), '2026-12-05')).toHaveLength(0)
    expect(store.getSnapshot().bookings).toEqual(initial.bookings)
  })

  it('cobrar al cargar: el turno queda pago y la caja lo cuenta una sola vez', async () => {
    const { store, actions } = setup()
    const before = daySummary(store.getSnapshot(), '2026-12-04').collected
    const made = await actions.createBooking({
      courtId: C1,
      date: '2026-12-05',
      timeStart: '10:00',
      timeEnd: '11:00',
      type: 'spontaneous',
      guestName: 'Juan',
      depositStatus: 'paid',
      depositAmount: 4_000_000,
      depositMethod: 'transfer',
    })
    expect(made.success).toBe(true)
    const row = gridBookings(store.getSnapshot(), '2026-12-05')[0]!
    expect(row).toMatchObject({ pending: 0, totalPaid: 4_000_000 })
    const after = daySummary(store.getSnapshot(), '2026-12-04')
    expect(after.collected - before).toBe(4_000_000)
    expect(cashFlowList(store.getSnapshot(), '2026-12-04')[0]).toMatchObject({
      amount: 4_000_000,
      method: 'transfer',
      counterpartName: 'Juan',
    })
    const tooMuch = await actions.createBooking({
      courtId: C1,
      date: '2026-12-05',
      timeStart: '12:00',
      timeEnd: '13:00',
      type: 'spontaneous',
      depositStatus: 'paid',
      depositAmount: 5_000_000,
      depositMethod: 'cash',
    })
    expect(tooMuch).toEqual({
      success: false,
      error: 'Lo cobrado no puede superar el precio del turno.',
    })
  })

  it('las acciones del panel cobran, venden y anotan sobre el mismo estado', async () => {
    const { store, actions, tick } = setup()
    const state = store.getSnapshot()
    const playing = state.bookings.find((b) => b.guestName === 'La Banda del Sur')!
    const red = state.bookings.find((b) => b.guestName === 'Los del martes')!

    expect(
      await actions.slotPanel.chargeDebtAction({
        bookingId: red.id,
        charges: [{ amount: 4_000_000, method: 'cash' }],
      }),
    ).toEqual({ success: true })
    expect(
      await actions.slotPanel.addBookingChargeAction({
        bookingId: playing.id,
        charges: [{ amount: 1_000_000, method: 'cash', team: 2 }],
      }),
    ).toEqual({ success: true })

    const consumos = await actions.slotPanel.listBookingConsumosAction!({ bookingId: playing.id })
    expect(consumos).toMatchObject({ success: true, consumos: [{ totalAmount: 600_000 }] })

    // El reloj del almacén manda: una hora después, el que se jugaba ya terminó.
    tick(60 * 60 * 1000)
    expect(
      await actions.slotPanel.completeAndChargeBookingAction({
        bookingId: playing.id,
        charges: [{ amount: 1_000_000, method: 'cash', team: 2 }],
      }),
    ).toEqual({ success: true })
    expect(
      gridBookings(store.getSnapshot(), '2026-12-04').find((b) => b.id === playing.id),
    ).toMatchObject({ status: 'completed', pending: 0 })

    const catalogResult = await actions.vender.loadCatalogAction()
    expect(catalogResult).toMatchObject({ success: true })
    const gaseosa = catalog(store.getSnapshot()).find((p) => p.name === 'Gaseosa 500 ml')!
    expect(
      await actions.vender.sellTicketAction({
        lines: [{ productId: gaseosa.id, qty: 1 }],
        method: 'cash',
        clientIdempotencyKey: 'v1',
      }),
    ).toEqual({ success: true, total: 250_000 })
    expect(
      await actions.vender.createTabAction({
        debtorName: 'Cacho',
        lines: [{ productId: gaseosa.id, qty: 1 }],
        clientIdempotencyKey: 'v2',
      }),
    ).toEqual({ success: true, debtorName: 'Cacho', total: 250_000 })
    expect(catalog(store.getSnapshot()).find((p) => p.id === gaseosa.id)!.stock).toBe(22)

    expect(await actions.createAbonado({} as never)).toEqual({
      success: false,
      error: DEMO_UNSUPPORTED,
    })
  })
})

describe('configuración que viaja al navegador', () => {
  it('lleva canchas, precios y horario, y nada de personas ni cuentas', () => {
    const tenant = {
      name: 'La Canchita',
      slug: 'borrador-x',
      address: 'Calle 1 123',
      city: 'Rosario',
      province: 'Santa Fe',
      phone: '+54 341 555 0000',
      email: 'duenio@example.com',
      whatsapp: '+54 341 555 0000',
      mpAccessToken: 'secreto',
      openingHours: config.openingHours!,
      closesNextDay: false,
      settings: { canteen_enabled: false, has_fixed_teams: true },
    } as unknown as TenantRow
    const courts = [
      { id: C1, name: 'Cancha 1', format: 7, pricing: PRICING, status: 'online' },
      { id: 'off', name: 'Cancha vieja', format: 5, pricing: PRICING, status: 'offline' },
    ] as unknown as CourtRow[]
    const out = demoConfigFromDraft(tenant, courts)
    expect(out).toEqual({
      name: 'La Canchita',
      slug: 'la-canchita',
      address: 'Calle 1 123',
      city: 'Rosario',
      province: 'Santa Fe',
      openingHours: config.openingHours,
      closesNextDay: false,
      courts: [{ id: C1, name: 'Cancha 1', format: 7, pricing: PRICING }],
      canteenEnabled: false,
    })
    expect(JSON.stringify(out)).not.toMatch(/555|example\.com|secreto/)
  })
})
