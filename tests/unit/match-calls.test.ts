import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { badgeLabel } from '@/lib/booking/match-call-badge'
import { publishMatchCallSchema } from '@/modules/match-calls/match-call.schema'
import {
  callDayTime,
  callHeadline,
  dayPhrase,
  joinerMessage,
  requesterMessage,
  signupsLabel,
} from '@/modules/match-calls/match-call-display'
import { signMatchCallToken, verifyMatchCallToken } from '@/shared/security/match-call-token'

const ID = '11111111-1111-4111-8111-111111111111'
// Sábado 26 de diciembre de 2026, 21:00 en Buenos Aires.
const startsAt = new Date('2026-12-27T00:00:00Z')
const at = (iso: string) => new Date(iso)
const rival = { kind: 'rival', playersWanted: null } as const
const keeper = { kind: 'goalkeeper', playersWanted: null } as const
const players = (n: number) => ({ kind: 'players', playersWanted: n }) as const

describe('textos del aviso', () => {
  it('el día sale en hora argentina, también después de las 21', () => {
    expect(dayPhrase(startsAt, at('2026-12-26T15:00:00Z'))).toBe('hoy')
    // 22:30 del viernes 25 en Buenos Aires, ya sábado en UTC.
    expect(dayPhrase(startsAt, at('2026-12-26T01:30:00Z'))).toBe('mañana')
    expect(dayPhrase(startsAt, at('2026-12-22T15:00:00Z'))).toBe('el sábado 26')
    expect(callDayTime(startsAt)).toBe('Sábado 26, 21:00')
  })

  it('título y marca de la Grilla, con singular y plural', () => {
    const now = at('2026-12-26T15:00:00Z')
    expect(callHeadline({ ...rival, startsAt }, now)).toBe('Rival para hoy')
    expect(callHeadline({ ...players(1), startsAt }, now)).toBe('1 jugador para hoy')
    expect(callHeadline({ ...players(3), startsAt }, now)).toBe('3 jugadores para hoy')
    expect(badgeLabel(rival).long).toBe('Busca rival')
    expect(badgeLabel(keeper).long).toBe('Falta arquero')
    expect(badgeLabel(players(1)).long).toBe('Falta 1')
    expect(badgeLabel(players(3)).long).toBe('Faltan 3')
  })

  it('cuenta equipos si se busca rival y personas si no', () => {
    expect(signupsLabel('rival', 0)).toBe('Todavía no se anotó nadie')
    expect(signupsLabel('rival', 1)).toBe('Se anotó 1 equipo')
    expect(signupsLabel('rival', 2)).toBe('Se anotaron 2 equipos')
    expect(signupsLabel('players', 2)).toBe('Se anotaron 2 personas')
  })

  it('los mensajes de WhatsApp dicen qué, cuándo y dónde', () => {
    const now = at('2026-12-26T15:00:00Z')
    const call = { startsAt, tenantName: 'La Redonda' }
    for (const need of [rival, keeper, players(2)]) {
      const text = joinerMessage({ ...need, ...call }, now)
      expect(text).toContain('para hoy a las 21:00 en La Redonda')
    }
    const url = 'https://turnogol.app/la-redonda/se-busca/x/mio/y'
    expect(requesterMessage({ ...rival, startsAt }, 'Nico', url, now)).toMatch(
      /^Hola Nico, ya publicamos/,
    )
    expect(requesterMessage({ ...rival, startsAt }, null, url, now)).toMatch(/^Hola, ya publicamos/)
    expect(requesterMessage({ ...rival, startsAt }, null, url, now).endsWith(url)).toBe(true)
  })
})

describe('publishMatchCallSchema', () => {
  const input = { bookingId: ID, ...rival, phone: '' }

  it.each([
    input,
    { ...input, ...keeper },
    { ...input, ...players(1) },
    { ...input, ...players(21) },
  ])('acepta $kind con $playersWanted', (v) => {
    expect(publishMatchCallSchema.safeParse(v).success).toBe(true)
  })

  it.each([
    { ...input, ...players(0) },
    { ...input, ...players(22) },
    { ...input, kind: 'players' },
    { ...input, playersWanted: 3 },
    { ...input, kind: 'open' },
    { ...input, bookingId: 'x' },
    { ...input, phone: '1'.repeat(31) },
  ])('rechaza %j', (v) => {
    expect(publishMatchCallSchema.safeParse(v).success).toBe(false)
  })
})

describe('el link privado de quien lo pidió', () => {
  beforeEach(() => vi.stubEnv('IMPERSONATION_COOKIE_SECRET', 'secreto-de-prueba-largo'))
  afterEach(() => vi.unstubAllEnvs())

  it('vale solo para su aviso', () => {
    const token = signMatchCallToken(ID)
    expect(verifyMatchCallToken(ID, token)).toBe(true)
    expect(verifyMatchCallToken(ID.toUpperCase(), token)).toBe(true)
    expect(verifyMatchCallToken(ID.replace('1', '2'), token)).toBe(false)
  })

  it('basura, otro secreto o sin secreto: false, sin tirar error', () => {
    const token = signMatchCallToken(ID)
    for (const bad of ['', 'x', `${token}a`, 'ñ'.repeat(43)]) {
      expect(verifyMatchCallToken(ID, bad)).toBe(false)
    }
    vi.stubEnv('IMPERSONATION_COOKIE_SECRET', 'otro-secreto-de-prueba')
    expect(verifyMatchCallToken(ID, token)).toBe(false)
    vi.stubEnv('IMPERSONATION_COOKIE_SECRET', '')
    expect(verifyMatchCallToken(ID, token)).toBe(false)
  })
})
