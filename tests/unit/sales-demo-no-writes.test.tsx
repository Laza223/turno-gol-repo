// @vitest-environment happy-dom
//
// Capa 4 de "la demo no escribe en ningún lado" (plan del modo venta, bloque 2):
// la demo entera, SIN la guardia del navegador, recorre el lado del jugador y las
// pantallas del dueño, y nada llama a la red, al almacenamiento, a las cookies, al
// router ni a Supabase. Si falla, una pieza reusada pide algo por su cuenta y la
// guardia estaría tapando un agujero de la arquitectura.
import '@testing-library/jest-dom/vitest'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

const spies = vi.hoisted(() => ({
  router: {
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
    prefetch: vi.fn(),
    back: vi.fn(),
    forward: vi.fn(),
  },
  supabase: vi.fn(),
  guard: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  useRouter: () => spies.router,
  usePathname: () => '/super-admin/venta/x/demo',
  useSearchParams: () => new URLSearchParams(window.location.search),
}))
vi.mock('@/lib/supabase/client', () => ({
  createClient: (...args: unknown[]) => {
    spies.supabase(...args)
    throw new Error('Supabase desde la demo')
  },
}))
// Sin la guardia: se prueba la arquitectura, no el cinturón.
vi.mock('@/app/(super-admin)/super-admin/venta/_demo/demo-guard', () => ({
  installDemoGuard: () => {
    spies.guard()
    return () => {}
  },
}))
vi.mock('@/app/(super-admin)/super-admin/venta/_demo/demo-sentry', () => ({
  muteSentryDuringDemo: () => () => {},
}))

import { DemoApp } from '@/app/(super-admin)/super-admin/venta/_demo/DemoApp'
import type { DemoConfig } from '@/modules/sales-demo/demo.types'

// Jueves 4/12/2026 19:30 ART: la noche de ejemplo va de 17 a 21 y a las 22 queda libre.
const NOW = Date.parse('2026-12-04T19:30:00-03:00')
const hours = { open: '08:00', close: '00:00' }
const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']
const config: DemoConfig = {
  name: 'La Canchita',
  slug: 'borrador-x',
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
    {
      id: 'c0000000-0000-4000-8000-000000000001',
      name: 'Cancha 1',
      format: 5,
      pricing: { rules: [{ days: DAYS, from: '00:00', to: '00:00', price: 4_000_000 }] },
    },
    {
      id: 'c0000000-0000-4000-8000-000000000002',
      name: 'Cancha 2',
      format: 5,
      pricing: { rules: [{ days: DAYS, from: '00:00', to: '00:00', price: 4_000_000 }] },
    },
  ],
  canteenEnabled: true,
}

const fetchSpy = vi.fn(async () => {
  throw new Error('fetch desde la demo')
})
const storageSpy = vi.fn()
const cookieSpy = vi.fn()
const originals = {
  fetch: globalThis.fetch,
  setItem: Storage.prototype.setItem,
  removeItem: Storage.prototype.removeItem,
  clear: Storage.prototype.clear,
}

beforeAll(() => {
  // La suite comparte la página entre archivos: otro test puede dejar su query en la URL.
  window.history.replaceState(null, '', '/super-admin/venta/x/demo')
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  globalThis.fetch = fetchSpy as unknown as typeof fetch
  Storage.prototype.setItem = function (key: string) {
    storageSpy('set', key)
  }
  Storage.prototype.removeItem = function (key: string) {
    storageSpy('remove', key)
  }
  Storage.prototype.clear = function () {
    storageSpy('clear')
  }
  Object.defineProperty(document, 'cookie', {
    configurable: true,
    get: () => '',
    set: (value: string) => cookieSpy(value),
  })
})

afterAll(() => {
  vi.useRealTimers()
  globalThis.fetch = originals.fetch
  Storage.prototype.setItem = originals.setItem
  Storage.prototype.removeItem = originals.removeItem
  Storage.prototype.clear = originals.clear
  delete (document as { cookie?: string }).cookie
})

afterEach(cleanup)

function expectNothingWritten() {
  expect(fetchSpy).not.toHaveBeenCalled()
  expect(storageSpy).not.toHaveBeenCalled()
  expect(cookieSpy).not.toHaveBeenCalled()
  expect(spies.supabase).not.toHaveBeenCalled()
  for (const [name, fn] of Object.entries(spies.router)) {
    expect({ name, calls: fn.mock.calls.length }).toEqual({ name, calls: 0 })
  }
}

describe('la demo de venta no escribe en ningún lado', () => {
  it('el jugador reserva y el dueño lo ve en la grilla, en Hoy y en la caja', async () => {
    render(<DemoApp config={config} exitHref="/super-admin/venta/x" />)
    expect(spies.guard).toHaveBeenCalled()

    // Jugador: la ficha con las horas libres de hoy.
    fireEvent.click(await screen.findByRole('button', { name: /^22:00/ }))
    const bar = within(await screen.findByRole('complementary', { name: 'Tu turno' }))
    fireEvent.click(bar.getByRole('button', { name: /Reservar/ }))

    // La confirmación reemplaza la ficha, como `/reservar`; "Volver" trae la hora elegida.
    expect(await screen.findByRole('heading', { name: 'Confirmá tu turno' })).toBeVisible()
    expect(screen.queryByRole('complementary', { name: 'Tu turno' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Volver' }))
    const again = within(await screen.findByRole('complementary', { name: 'Tu turno' }))
    fireEvent.click(again.getByRole('button', { name: /Reservar/ }))

    fireEvent.change(await screen.findByLabelText('Tu nombre'), { target: { value: 'Tomás' } })
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar reserva' }))

    expect(await screen.findByRole('heading', { name: '¡Reserva confirmada!' })).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Ver cómo le llega al dueño' }))

    // Dueño: el aviso con el asunto real del mail, y la grilla del día.
    const notice = (await screen.findByText('Te llegó un mail')).closest('[role="status"]')!
    expect(notice).toHaveTextContent('Nueva reserva — Cancha')
    expect(notice).toHaveTextContent('22:00')
    await waitFor(() => expect(screen.getAllByText(/Tomás/).length).toBeGreaterThan(0))

    // El cobro real de la grilla (Caja Rápida), con "+ Cantina" anotando al turno.
    fireEvent.click(await screen.findByRole('button', { name: /Los del martes/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Sumar cantina al turno' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Uno más de Gaseosa 500 ml' }))
    fireEvent.click(screen.getByRole('button', { name: /^Sumar .* a la cuenta$/ }))
    // Anotar vuelve al cobro después de la promesa del motor (y de la animación de la hoja).
    expect(await screen.findByRole('form', { name: 'Cobrar' }, { timeout: 5000 })).toBeVisible()
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' })

    // Hoy: lo que hay para cobrar.
    fireEvent.click(screen.getAllByRole('button', { name: 'Hoy' })[0]!)
    await waitFor(() => expect(screen.getAllByText(/Los del martes/).length).toBeGreaterThan(0))

    // Caja: lo cobrado en la noche de ejemplo.
    fireEvent.click(screen.getAllByRole('button', { name: 'Caja' })[0]!)
    expect(await screen.findByText('Turnos y señas')).toBeVisible()

    // De vuelta al jugador, con una hora elegida (la ficha la guarda en la URL)...
    fireEvent.click(screen.getByRole('button', { name: 'Jugador' }))
    fireEvent.click(await screen.findByRole('button', { name: /^21:00/ }))
    expect(await screen.findByRole('complementary', { name: 'Tu turno' })).toBeVisible()
    expect(window.location.search).toContain('hora=21')

    // ...Reiniciar la deja como al principio: sin la reserva de recién y sin hora elegida.
    fireEvent.click(screen.getByRole('button', { name: /Reiniciar/ }))
    const hour = await screen.findByRole('button', { name: /^22:00/ })
    expect(screen.queryByRole('complementary', { name: 'Tu turno' })).toBeNull()
    const params = new URLSearchParams(window.location.search)
    expect(['date', 'hora', 'formato'].filter((k) => params.has(k))).toEqual([])
    fireEvent.click(hour)
    expect(await screen.findByRole('complementary', { name: 'Tu turno' })).toBeVisible()

    expectNothingWritten()
  })

  it('dice qué completó con valores de ejemplo', async () => {
    render(<DemoApp config={{ ...config, courts: [] }} exitHref="/super-admin/venta/x" />)
    expect(
      await screen.findByText('Canchas y precios de ejemplo. Faltan en el borrador.'),
    ).toBeVisible()
    cleanup()
    render(<DemoApp config={config} exitHref="/super-admin/venta/x" />)
    await screen.findByRole('button', { name: /^22:00/ })
    expect(screen.queryByText(/de ejemplo\./)).toBeNull()
    expectNothingWritten()
  })
})
