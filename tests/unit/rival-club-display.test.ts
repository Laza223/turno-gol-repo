import { describe, expect, it } from 'vitest'
import {
  clubDayMonth,
  clubShareHref,
  clubShareMessage,
  daysLeftLabel,
  daysUntil,
  firstFreeNumber,
  formingDeadline,
  formingMeterNote,
  isClubNumber,
} from '@/modules/rival/club-display'
import {
  clubNameKey,
  isValidInitials,
  normalizeClubName,
  normalizeInitials,
  suggestInitials,
} from '@/modules/rival/club-visual'

const DAY = 86_400_000

describe('Mi Club: fechas y plazos', () => {
  it('el día sale en Argentina, no en UTC', () => {
    // 17/01 01:30 UTC = 16/01 22:30 en Argentina.
    expect(clubDayMonth(new Date('2027-01-17T01:30:00Z'))).toBe('16 de enero')
    expect(clubDayMonth(new Date('2027-01-17T03:30:00Z'))).toBe('17 de enero')
  })

  it('lo que falta de hoy cuenta como un día', () => {
    const now = new Date('2026-12-18T12:00:00Z')
    expect(daysUntil(new Date(now.getTime() + 3 * DAY), now)).toBe(3)
    expect(daysUntil(new Date(now.getTime() + 2.2 * DAY), now)).toBe(3)
    expect(daysUntil(new Date(now.getTime() - DAY), now)).toBe(0)
  })

  it('recién fundado quedan 14 días; el último día se dice así', () => {
    const created = new Date('2026-12-18T12:00:00Z')
    const deadline = formingDeadline(created)
    expect(daysLeftLabel(deadline, new Date(created.getTime() + 1000))).toBe('Quedan 14 días')
    expect(daysLeftLabel(deadline, new Date(deadline.getTime() - 1.5 * DAY))).toBe('Quedan 2 días')
    expect(daysLeftLabel(deadline, new Date(deadline.getTime() - 3_600_000))).toBe('Último día')
  })

  it('con 4 fichados el medidor dice que falta 1 y cuántos días quedan', () => {
    const created = new Date('2026-12-18T12:00:00Z')
    expect(formingMeterNote(4, created, created)).toBe('Falta 1 · quedan 14 días')
    expect(formingMeterNote(3, created, created)).toBe('Quedan 14 días')
  })
})

describe('Mi Club: números', () => {
  it('el primer libre empieza por la grilla', () => {
    expect(firstFreeNumber([])).toBe(1)
    expect(firstFreeNumber([1, 2, 3])).toBe(4)
    expect(firstFreeNumber(Array.from({ length: 98 }, (_, i) => i + 1))).toBe(99)
  })

  it('un número va del 1 al 99, entero', () => {
    expect(isClubNumber(1)).toBe(true)
    expect(isClubNumber(99)).toBe(true)
    expect(isClubNumber(0)).toBe(false)
    expect(isClubNumber(100)).toBe(false)
    expect(isClubNumber(7.5)).toBe(false)
    expect(isClubNumber('7')).toBe(false)
  })
})

describe('Mi Club: nombre y siglas', () => {
  it('la clave es la misma que la de la base (sin tildes ni símbolos)', () => {
    expect(clubNameKey('Deportivo Potrero')).toBe('deportivopotrero')
    expect(clubNameKey('  deportivo-potréro. ')).toBe('deportivopotrero')
  })

  it('el nombre se guarda sin espacios de más', () => {
    expect(normalizeClubName('  Los   de  la B ')).toBe('Los de la B')
  })

  it('las siglas se sugieren y se limpian', () => {
    expect(suggestInitials('Deportivo Potrero')).toBe('DP')
    expect(suggestInitials('Los de la B')).toBe('LDL')
    expect(suggestInitials('Ñandú')).toBe('NA')
    expect(normalizeInitials('d.p')).toBe('DP')
    expect(normalizeInitials('ñu')).toBe('ÑU')
    expect(isValidInitials('D')).toBe(false)
    expect(isValidInitials('DPX')).toBe(true)
  })
})

describe('Mi Club: el mensaje para el grupo', () => {
  it('lleva el nombre y el link, y va a WhatsApp sin número', () => {
    const url = 'https://turnogol.app/rival/fichar/ABCDEFGHJKMNPQRSTUVWXYZ234567892'
    expect(clubShareMessage('Deportivo Potrero', url)).toBe(
      `¡Fichá en Deportivo Potrero! Elegí tu número acá: ${url}`,
    )
    const href = clubShareHref('Deportivo Potrero', url)
    expect(href.startsWith('https://wa.me/?text=')).toBe(true)
    expect(decodeURIComponent(href.split('text=')[1] ?? '')).toContain(url)
  })
})

describe('Mi Club: la barra de RIVAL', () => {
  it('Mi Club va con barra; fundar, escudo y fichar tienen su propio pie', async () => {
    const { rivalScreenMode, isRivalTeamsPath } = await import('@/components/site/rival-nav')
    expect(rivalScreenMode('/rival/club')).toBe('full')
    expect(rivalScreenMode('/rival/club/fundar')).toBe('bare')
    expect(rivalScreenMode('/rival/club/escudo')).toBe('bare')
    expect(rivalScreenMode('/rival/fichar/ABCDEFGHJKMNPQRSTUVWXYZ234567892')).toBe('bare')
    expect(rivalScreenMode('/rival/clubes')).toBeNull()
    expect(isRivalTeamsPath('/rival/club')).toBe(true)
  })
})
