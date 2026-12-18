import { describe, expect, it } from 'vitest'
import {
  entrySubLabel,
  initialOf,
  isFijoSlot,
  matchdayBadge,
  matchdayDayTime,
  matchdayHeadline,
  matchdayState,
  matchdayTitle,
  matchdayWhere,
  quotaLabel,
} from '@/modules/rival/matchday-display'

// 00:30 UTC del miércoles 16 = 21:30 ART del martes 15: un día derivado en UTC diría miércoles.
const LATE = new Date('2026-12-16T00:30:00Z')

describe('matchday-display', () => {
  it('día y hora en ART, nunca en UTC', () => {
    expect(matchdayDayTime(LATE)).toBe('Martes 15 dic · 21:30')
  })

  it('título corto: "Hoy" solo el mismo día en ART, y abajo la fecha', () => {
    expect(matchdayHeadline(LATE, new Date('2026-12-14T15:00:00Z'))).toBe('Martes 21:30')
    // 23:00 UTC del 15 = 20:00 ART del mismo martes.
    expect(matchdayHeadline(LATE, new Date('2026-12-15T23:00:00Z'))).toBe('Hoy 21:30')
    expect(
      matchdayWhere({ startsAt: LATE, tenantName: 'Norte', courtName: 'Cancha 2', format: 5 }),
    ).toBe('15 de diciembre · Norte · Cancha 2 · Fútbol 5')
  })

  it('título con la cancha solo si la hay', () => {
    expect(matchdayTitle({ tenantName: 'Norte', courtName: 'Cancha 2' })).toBe('Norte · Cancha 2')
    expect(matchdayTitle({ tenantName: 'Norte', courtName: null })).toBe('Norte')
  })

  it('etiqueta: Fijo con día y hora, o partido suelto', () => {
    expect(matchdayBadge({ kind: 'fijo', startsAt: LATE })).toBe('Fijo · Martes 21:30')
    expect(matchdayBadge({ kind: 'casual', startsAt: LATE })).toBe('Partido suelto')
    // Una fecha en otro horario sigue rotulada con el del grupo.
    const fijoName = 'Viernes 21:00 · Complejo Norte'
    expect(matchdayBadge({ kind: 'fijo', startsAt: LATE, fijoName })).toBe('Fijo · Viernes 21:00')
    expect(matchdayBadge({ kind: 'fijo', startsAt: LATE, fijoName: 'Los pibes' })).toBe(
      'Fijo · Martes 21:30',
    )
  })

  it('estado: cancelado manda sobre el turno', () => {
    expect(matchdayState({ status: 'canceled', bookingState: 'verified' })).toEqual({
      label: 'Partido cancelado',
      tone: 'red',
    })
    expect(matchdayState({ status: 'open', bookingState: 'lost' }).tone).toBe('red')
    expect(matchdayState({ status: 'open', bookingState: 'unlinked' })).toEqual({
      label: 'Sin turno reservado',
      tone: 'amber',
    })
    expect(matchdayState({ status: 'open', bookingState: 'verified' }).tone).toBe('ok')
  })

  it('cupo: faltan, falta 1 y completo', () => {
    expect(quotaLabel({ startersCount: 8, maxStarters: 10 })).toBe('8/10 en cancha · faltan 2')
    expect(quotaLabel({ startersCount: 9, maxStarters: 10 })).toBe('9/10 en cancha · falta 1')
    expect(quotaLabel({ startersCount: 10, maxStarters: 10 })).toBe('Cancha completa · 10/10')
  })

  it('debajo del nombre: Vos, o el vínculo del invitado con quien lo anotó', () => {
    const base = { isMe: false, origin: 'self' as const, guestRelation: null, hostName: null }
    expect(entrySubLabel(base)).toBeNull()
    expect(entrySubLabel({ ...base, isMe: true })).toBe('Vos')
    expect(
      entrySubLabel({ ...base, origin: 'guest', guestRelation: 'family', hostName: 'Nico' }),
    ).toBe('Familiar de Nico')
    expect(entrySubLabel({ ...base, origin: 'guest' })).toBe('Invitado')
  })

  it('Fijo: día y hora en ART (el martes 21:30 ART es miércoles en UTC)', () => {
    expect(isFijoSlot({ weekday: 2, localTime: '21:30' }, LATE)).toBe(true)
    expect(isFijoSlot({ weekday: 3, localTime: '21:30' }, LATE)).toBe(false)
    expect(isFijoSlot({ weekday: 2, localTime: '21:00' }, LATE)).toBe(false)
  })

  it('inicial por punto de código (un emoji no se parte)', () => {
    expect(initialOf('  nico')).toBe('N')
    expect(initialOf('⚽ Tincho')).toBe('⚽')
    expect(initialOf('')).toBe('?')
  })
})
