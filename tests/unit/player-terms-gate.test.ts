import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { NextRequest, NextResponse } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type * as RivalService from '@/modules/rival/rival.service'

// Un jugador con sesión pero sin `agreed_to_terms_at` (ADR-012: términos y +18) no puede escribir
// nada: se lo manda a /aceptar-terminos con el destino puesto. La base se mockea en su borde
// (`withPlayerContext`), así el guard corre de verdad.
const db = vi.hoisted(() => ({
  agreedToTermsAt: null as Date | null,
  writes: 0,
  noRow: false,
}))

vi.mock('next/navigation', () => {
  const redirect = (url: string) => {
    throw new Error(`REDIRECT:${url}`)
  }
  return {
    redirect: vi.fn(redirect),
    permanentRedirect: vi.fn(redirect),
    notFound: vi.fn(() => {
      throw new Error('NOT_FOUND')
    }),
    RedirectType: { replace: 'replace', push: 'push' },
  }
})
vi.mock('next/font/google', () => ({ Archivo: () => ({ variable: 'font' }) }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/modules/auth/auth.middleware', () => ({
  extractAuthUser: vi.fn(async () => ({
    type: 'player',
    id: 'auth-1',
    playerId: 'player-1',
    email: 'jugador@example.com',
  })),
}))
vi.mock('@/modules/auth/sign-out.action', () => ({ signOutAction: vi.fn() }))
vi.mock('@/shared/db/client', () => ({
  getDb: vi.fn(),
  getWorkerSql: vi.fn(),
  withTenantContext: vi.fn(),
  withPlayerContext: vi.fn(async (_id: string, fn: (tx: unknown) => unknown) => {
    const rows = db.noRow ? [] : [{ agreedToTermsAt: db.agreedToTermsAt }]
    const chain = { from: () => chain, where: () => chain, limit: async () => rows }
    return fn({
      select: () => chain,
      update: () => {
        db.writes++
        throw new Error('WRITE')
      },
    })
  }),
}))
vi.mock('@/shared/rate-limit', () => ({
  enforce: vi.fn(async () => ({ ok: true })),
  parseClientIp: vi.fn(() => '127.0.0.1'),
}))
vi.mock('@/shared/middleware/observability', () => ({
  runRequestObservability: (_req: unknown, run: () => unknown) => run(),
  tagSession: vi.fn(),
}))
vi.mock('@/modules/rival/rival.flags', () => ({
  isRivalEnabled: vi.fn(async () => true),
  isMatchdayEnabled: vi.fn(async () => true),
  isMatchdayPublic: vi.fn(() => false),
}))

// Lo que estas dos pantallas leen ANTES de mirar la sesión.
vi.mock('@/modules/rival/rival.service', async (importOriginal) => ({
  ...(await importOriginal<typeof RivalService>()),
  listBoardTenants: vi.fn(async () => []),
  listBoard: vi.fn(async () => ({ matches: [], nextCursor: null })),
  listEligibleTenants: vi.fn(async () => []),
}))
vi.mock('@/modules/tenants/public.service', () => ({
  getPublicTenant: vi.fn(async () => ({ status: 'active', allowOnlineBooking: true })),
  getPublicAvailability: vi.fn(async () => ({
    courts: [{ id: 'c1', format: 5, slots: [{ time: '20:00', status: 'free', price: 100 }] }],
  })),
}))

import ConfiguracionPage from '@/app/(player)/configuracion/page'
import { updateProfileAction } from '@/app/(player)/configuracion/actions'
import HoyPage from '@/app/(player)/hoy/page'
import MisReservasPage from '@/app/(player)/mis-reservas/page'
import { joinMatchAction } from '@/app/(player)/rival/actions'
import ArmarPage from '@/app/(player)/rival/armar/page'
import CanchaPage from '@/app/(player)/rival/cancha/[code]/page'
import { joinMatchdayAction } from '@/app/(player)/rival/matchday-actions'
import RivalMatchPage from '@/app/(player)/rival/p/[code]/page'
import RivalPage from '@/app/(player)/rival/page'
import RivalBoardMatchPage from '@/app/(player)/rival/partido/[id]/page'
import { removeRivalPhotoAction } from '@/app/(player)/rival/photo-actions'
import {
  createBookingAndCheckout,
  retryDepositPaymentAction,
} from '@/app/(public)/[slug]/reservar/actions'
import ReservarPage from '@/app/(public)/[slug]/reservar/page'
import { needsTermsAcceptance } from '@/modules/players/terms-gate'
import { withPlayer } from '@/server/middleware/with-player'

async function outcome(run: () => Promise<unknown>): Promise<string> {
  try {
    await run()
  } catch (err) {
    return (err as Error).message.replace('REDIRECT:', '')
  }
  return 'no redirigió'
}

const gate = (next: string) => `/aceptar-terminos?next=${encodeURIComponent(next)}`
const MATCH_ID = '11111111-1111-4111-8111-111111111111'
const BOOKING_ID = '22222222-2222-4222-8222-222222222222'

function form(fields: Record<string, string>): FormData {
  const data = new FormData()
  for (const [key, value] of Object.entries(fields)) data.set(key, value)
  return data
}

beforeEach(() => {
  db.agreedToTermsAt = null
  db.writes = 0
  db.noRow = false
})

describe('páginas de jugador sin términos aceptados', () => {
  it.each([
    ['/configuracion', () => ConfiguracionPage()],
    ['/rival', () => RivalPage({ searchParams: Promise.resolve({}) })],
    ['/rival/armar', () => ArmarPage({ searchParams: Promise.resolve({}) })],
    [
      '/rival/p/ABCDEFGHJK',
      () =>
        RivalMatchPage({
          params: Promise.resolve({ code: 'ABCDEFGHJK' }),
          searchParams: Promise.resolve({}),
        }),
    ],
    [
      // El vínculo de intención del "Voy" sobrevive a la pantalla de términos.
      '/rival/p/ABCDEFGHJKMN?rival_intent=tok',
      () =>
        CanchaPage({
          params: Promise.resolve({ code: 'ABCDEFGHJKMN' }),
          searchParams: Promise.resolve({ rival_intent: 'tok' }),
        }),
    ],
    [
      `/rival/partido/${MATCH_ID}`,
      () => RivalBoardMatchPage({ params: Promise.resolve({ id: MATCH_ID }) }),
    ],
  ])('%s manda a /aceptar-terminos con su destino', async (path, run) => {
    expect(await outcome(run)).toBe(gate(path))
  })

  it('la pantalla de reservar manda a /aceptar-terminos y conserva el turno elegido', async () => {
    const result = await outcome(() =>
      ReservarPage({
        params: Promise.resolve({ slug: 'complejo' }),
        searchParams: Promise.resolve({
          court: 'c1',
          date: '2099-01-01',
          time: '20:00',
          dur: '60',
        }),
      }),
    )
    expect(result).toBe(gate('/complejo/reservar?court=c1&date=2099-01-01&time=20%3A00&dur=60'))
  })
})

// Decisión del dueño (2026-12-13): ver y cancelar reservas es libre (ahora en `/hoy`). La
// cancelación se cubre en `mis-reservas-cancel-action.test.ts`, que corre entero sin aceptar.
describe('/hoy y /mis-reservas sin términos aceptados', () => {
  it.each([{}, { tab: 'historial' }])('/hoy no manda a /aceptar-terminos (%o)', async (query) => {
    const result = await outcome(() => HoyPage({ searchParams: Promise.resolve(query) }))
    expect(result).not.toContain('/aceptar-terminos')
  })

  it.each([{}, { tab: 'historial' }])(
    '/mis-reservas redirige a /hoy sin pasar por /aceptar-terminos (%o)',
    async (query) => {
      const result = await outcome(() => MisReservasPage({ searchParams: Promise.resolve(query) }))
      expect(result).not.toContain('/aceptar-terminos')
    },
  )
})

describe('needsTermsAcceptance', () => {
  it('sin fila de jugador no pide nada: aceptar no podría escribir y sería un bucle', async () => {
    db.noRow = true
    expect(await needsTermsAcceptance('player-1')).toBe(false)
  })
})

describe('Server Actions de jugador sin términos aceptados', () => {
  it.each([
    [
      'reservar',
      () =>
        createBookingAndCheckout(
          form({ slug: 'complejo', court: 'c1', date: '2099-01-01', time: '20:00' }),
        ),
      /^\/aceptar-terminos\?next=%2Fcomplejo%2Freservar%3F/,
    ],
    [
      'reintentar la seña',
      () => retryDepositPaymentAction(form({ bookingId: BOOKING_ID })),
      /^\/aceptar-terminos\?next=%2Freserva%2F/,
    ],
    [
      'guardar el perfil',
      () => updateProfileAction({ success: true }, form({ first_name: 'A', last_name: 'B' })),
      /^\/aceptar-terminos\?next=%2Fconfiguracion$/,
    ],
    [
      'sumarse en RIVAL',
      () => joinMatchAction('ABCDEFGHJK'),
      /^\/aceptar-terminos\?next=%2Frival$/,
    ],
    [
      'sumarse a una fecha',
      () => joinMatchdayAction('ABCDEFGHJKMN', 'field'),
      /^\/aceptar-terminos\?next=%2Frival$/,
    ],
    [
      'sacar la foto',
      () => removeRivalPhotoAction(),
      /^\/aceptar-terminos\?next=%2Fconfiguracion$/,
    ],
  ])('%s: redirige y no escribe', async (_name, run, expected) => {
    expect(await outcome(run)).toMatch(expected)
    expect(db.writes).toBe(0)
  })
})

describe('withPlayer', () => {
  const handler = vi.fn(async () => NextResponse.json({ ok: true }))
  const call = (method: string) =>
    withPlayer(handler)(new NextRequest('http://localhost/api/player/x', { method }))

  beforeEach(() => handler.mockClear())

  it.each(['POST', 'PUT', 'PATCH', 'DELETE'])('%s sin términos: 403 y no corre', async (method) => {
    const res = await call(method)
    expect(res.status).toBe(403)
    expect(await res.json()).toMatchObject({ error: { code: 'TERMS_REQUIRED' } })
    expect(handler).not.toHaveBeenCalled()
  })

  // La exportación de datos (Ley 25.326) es un GET: no se condiciona a aceptar nada.
  it('GET sin términos pasa', async () => {
    expect((await call('GET')).status).toBe(200)
    expect(handler).toHaveBeenCalledOnce()
  })

  it('POST con términos aceptados pasa', async () => {
    db.agreedToTermsAt = new Date()
    expect((await call('POST')).status).toBe(200)
  })
})

// Toda pantalla o action nueva del jugador tiene que pasar por el guard, o estar en esta lista
// con su motivo.
describe('ningún punto de entrada de jugador queda sin el guard', () => {
  const EXEMPT = [
    // Baja de la cuenta: se puede sin aceptar nada.
    'src/app/(player)/eliminar-cuenta/page.tsx',
    'src/app/(player)/eliminar-cuenta/actions.ts',
    // Ver y cancelar reservas es libre (decisión del dueño, 2026-12-13); las acciones de RIVAL exigen términos.
    'src/app/(player)/hoy/page.tsx',
    'src/app/(player)/mis-reservas/page.tsx',
    'src/app/(player)/mis-reservas/actions.ts',
  ]

  function files(dir: string): string[] {
    return readdirSync(resolve(__dirname, '../..', dir), { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name).replace(/\\/g, '/')],
    )
  }

  it('cada page/action de (player) que lee la sesión usa terms-gate', () => {
    const missing = files('src/app/(player)')
      .filter((f) => /(page|actions)\.tsx?$/.test(f) && !EXEMPT.includes(f))
      .filter((f) => {
        const src = readFileSync(resolve(__dirname, '../..', f), 'utf8')
        return /\bextractAuthUser\(/.test(src) && !src.includes('players/terms-gate')
      })
    expect(missing).toEqual([])
  })
})
