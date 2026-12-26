import { beforeEach, describe, expect, it, vi } from 'vitest'

// Mis Fijos: el filtro de nombres, los textos que dependen del reloj ART y los cortes de las
// actions antes de la base. Lo que decide la base está en `rival-fijos-app-role.test.ts`.

const h = vi.hoisted(() => ({
  card: vi.fn(),
  rename: vi.fn(),
  slot: vi.fn(),
  leave: vi.fn(),
  redirect: vi.fn(),
}))
vi.mock('@/modules/rival/suspension.service', () => ({ suspensionStop: async () => null }))
vi.mock('@/modules/players/terms-gate', () => ({ requireAcceptedTerms: vi.fn() }))
vi.mock('@/modules/rival/rival.flags', () => ({ isMatchdayEnabled: vi.fn(async () => true) }))
vi.mock('@/modules/auth/auth.middleware', () => ({
  extractAuthUser: vi.fn(async () => ({ type: 'player', playerId: 'p1' })),
}))
vi.mock('@/shared/rate-limit', () => ({ enforce: vi.fn(async () => ({ ok: true })) }))
vi.mock('@/lib/sentry', () => ({ captureException: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', () => ({ redirect: h.redirect }))
vi.mock('@/modules/rival/fijo.service', () => ({
  getRivalCard: h.card,
  renameFijo: h.rename,
  setFijoSlot: h.slot,
  leaveFijo: h.leave,
}))

import {
  leaveFijoAction,
  renameFijoAction,
  setFijoSlotAction,
} from '@/app/(player)/rival/fijo-actions'
import { fijoStatusLine, goalsTable, leaveText } from '@/modules/rival/fijo-display'
import type { FijoListItem } from '@/modules/rival/fijo.types'
import { isAllowedGroupName } from '@/modules/rival/name-filter'
import { RIVAL_CARD_TERMS_VERSION } from '@/modules/rival/rival-terms'

beforeEach(() => {
  vi.clearAllMocks()
  h.card.mockResolvedValue({ nickname: 'Tito', termsVersion: RIVAL_CARD_TERMS_VERSION })
  h.slot.mockResolvedValue('saved')
})

describe('filtro del nombre de grupo', () => {
  it.each(['Los Pibes', 'La Computadora FC', 'Jueves 21', 'Ñandúes', 'Los de Giles'])(
    'deja pasar %s',
    (name) => {
      expect(isAllowedGroupName(name)).toBe(true)
    },
  )
  it.each([
    'ab',
    'x'.repeat(25),
    'Los Putos',
    'Los boludos',
    'Las conchas',
    'Los cagones',
    'Los forros',
    'los p u t o s',
    'PÚUUT0',
    'llamá 1155667788',
    'wa.me/abc',
    'a@b.com',
    'Los​Pibes',
  ])('frena %s', (name) => {
    expect(isAllowedGroupName(name)).toBe(false)
  })
})

describe('textos de Mis Fijos', () => {
  const fijo: FijoListItem = {
    id: 'f',
    name: 'Martes 21:00',
    nameIsCustom: false,
    weekday: 2,
    localTime: '21:00',
    tenantName: 'Complejo',
    nextStartsAt: null,
    myStatus: null,
  }
  it('sin fecha armada: hoy vale hasta la hora, después la semana que viene (reloj ART)', () => {
    // Martes 15/12/2026 a las 20:00 y a las 22:00 ART.
    expect(fijoStatusLine(fijo, new Date('2026-12-15T23:00:00Z')).text).toBe(
      'Falta armar el martes 15',
    )
    expect(fijoStatusLine(fijo, new Date('2026-12-16T01:00:00Z')).text).toBe(
      'Falta armar el martes 22',
    )
  })
  it('con la fecha en otro horario dice la hora; en el del grupo, no', () => {
    const now = new Date('2026-12-14T15:00:00Z')
    const vas = { ...fijo, myStatus: 'starter' as const }
    // Martes 15 a las 21:00 y a las 18:00 ART.
    expect(
      fijoStatusLine({ ...vas, nextStartsAt: new Date('2026-12-16T00:00:00Z') }, now).text,
    ).toBe('Vas el martes 15')
    expect(
      fijoStatusLine({ ...vas, nextStartsAt: new Date('2026-12-15T21:00:00Z') }, now).text,
    ).toBe('Vas el martes 15 a las 18:00')
  })
  it('la tabla de goles saca a quien no hizo ninguno y desempata por menos partidos', () => {
    const row = { points: 0, wins: 0, streak: 0, isMe: false }
    const rows = [
      { ...row, nickname: 'A', goals: 0, played: 1 },
      { ...row, nickname: 'B', goals: 2, played: 5 },
      { ...row, nickname: 'C', goals: 2, played: 3 },
    ]
    expect(goalsTable(rows).map((r) => r.nickname)).toEqual(['C', 'B'])
  })
  it('salir dice quién queda de admin, o que el grupo se cierra', () => {
    expect(leaveText({ isAdmin: true, otherAdmin: null, heir: 'Ana' })).toContain('Ana queda como')
    expect(leaveText({ isAdmin: true, otherAdmin: null, heir: null })).toContain('se cierra')
  })
})

describe('actions de Mis Fijos', () => {
  it('con las reglas viejas no se escribe, pero sí se puede salir', async () => {
    h.card.mockResolvedValue({ nickname: 'Tito', termsVersion: 'rival-fase1-2026-12-11' })
    expect(await renameFijoAction('f', 'Los Pibes')).toMatchObject({ success: false })
    expect(h.rename).not.toHaveBeenCalled()
    await leaveFijoAction('f')
    expect(h.leave).toHaveBeenCalledWith('p1', 'f')
    expect(h.redirect).toHaveBeenCalledWith('/rival/equipos?ver=fijos&salio=1')
  })
  it('un nombre prohibido no llega a la base; vacío vuelve al automático', async () => {
    expect(await renameFijoAction('f', 'Los Putos')).toMatchObject({ success: false })
    expect(h.rename).not.toHaveBeenCalled()
    expect(await renameFijoAction('f', '   ')).toEqual({ success: true })
    expect(h.rename).toHaveBeenCalledWith('p1', 'f', null)
  })
  it('día y hora: valida la forma y avisa el horario ocupado', async () => {
    expect(await setFijoSlotAction('f', 8, '21:00')).toMatchObject({ success: false })
    expect(await setFijoSlotAction('f', 2, '24:00')).toMatchObject({ success: false })
    expect(h.slot).not.toHaveBeenCalled()
    h.slot.mockResolvedValue('slot_taken')
    expect(await setFijoSlotAction('f', 2, '21:00')).toMatchObject({ success: false })
  })
})
