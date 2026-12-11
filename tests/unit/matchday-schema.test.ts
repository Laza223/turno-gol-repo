import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  isMatchdayCode,
  maxStartersRange,
  nicknameSchema,
  parseCreateMatchdayForm,
} from '@/modules/rival/matchday.schema'
import { REFERRAL_CODE_ALPHABET } from '@/modules/referrals/referral.schema'

const TENANT = '3f2b8c1e-5d4a-4e6f-9a7b-0c1d2e3f4a5b'

afterEach(() => vi.useRealTimers())

describe('despacho del link por la forma del código', () => {
  it('12 símbolos del alfabeto: modelo nuevo; 10 (v1), 11 o 13: no', () => {
    expect(isMatchdayCode('ABCDEFGH23KM')).toBe(true)
    expect(isMatchdayCode('ABCDEFGH23')).toBe(false)
    expect(isMatchdayCode('ABCDEFGH23K')).toBe(false)
    expect(isMatchdayCode('ABCDEFGH23KMN')).toBe(false)
    expect(isMatchdayCode('abcdefgh23km')).toBe(false)
    expect(isMatchdayCode('ABCDEFGH10KM')).toBe(false)
  })
  it('el alfabeto es el mismo de la base (CHECK rival_matchdays_code_check)', () => {
    expect(REFERRAL_CODE_ALPHABET).toBe('ABCDEFGHJKMNPQRSTUVWXYZ23456789')
  })
})

describe('apodo (CHECK rival_player_cards_nickname_check)', () => {
  it('recorta y acepta 1 a 18', () => {
    expect(nicknameSchema.parse('  Nico  ')).toBe('Nico')
    expect(nicknameSchema.safeParse('x'.repeat(18)).success).toBe(true)
  })
  it('vacío, largo o con caracteres de control: no', () => {
    expect(nicknameSchema.safeParse('   ').success).toBe(false)
    expect(nicknameSchema.safeParse('x'.repeat(19)).success).toBe(false)
    expect(nicknameSchema.safeParse('Ni\u0007co').success).toBe(false)
  })
})

describe('cupo', () => {
  it('de formato × 2 a formato × 2 + 4', () => {
    expect(maxStartersRange(5)).toEqual({ min: 10, max: 14 })
    expect(maxStartersRange(11)).toEqual({ min: 22, max: 26 })
  })
})

describe('parseCreateMatchdayForm', () => {
  const base = {
    kind: 'casual',
    creatorRole: 'field',
    tenantId: TENANT,
    date: '2030-01-15',
    time: '21:00',
    format: '5',
    maxStarters: '10',
  }

  it('sin reserva: arma el instante ART y valida el cupo contra el formato', () => {
    const r = parseCreateMatchdayForm(base)
    expect(r).toMatchObject({ ok: true })
    if (!r.ok) return
    expect(r.input.startsAt?.toISOString()).toBe('2030-01-16T00:00:00.000Z')
    expect(r.input).toMatchObject({ kind: 'casual', fijoId: null, bookingId: null, format: 5 })
    expect(parseCreateMatchdayForm({ ...base, maxStarters: '15' })).toMatchObject({
      ok: false,
      field: 'maxStarters',
    })
  })

  it('con reserva: el complejo, la hora y el formato los pone el servidor', () => {
    const booking = '0c1d2e3f-4a5b-4e6f-9a7b-3f2b8c1e5d4a'
    const r = parseCreateMatchdayForm({
      kind: 'casual',
      creatorRole: 'none',
      maxStarters: '12',
      bookingId: booking,
    })
    expect(r).toMatchObject({
      ok: true,
      input: {
        bookingId: booking,
        tenantId: null,
        startsAt: null,
        format: null,
        creatorRole: 'none',
      },
    })
  })

  it('un Fijo nuevo es fijoId=null; uno existente, su uuid; basura, error', () => {
    expect(parseCreateMatchdayForm({ ...base, kind: 'fijo', fijoId: 'new' })).toMatchObject({
      ok: true,
      input: { kind: 'fijo', fijoId: null },
    })
    expect(parseCreateMatchdayForm({ ...base, kind: 'fijo', fijoId: TENANT })).toMatchObject({
      ok: true,
      input: { fijoId: TENANT },
    })
    expect(parseCreateMatchdayForm({ ...base, kind: 'fijo', fijoId: 'x' })).toMatchObject({
      ok: false,
    })
    // Un partido suelto ignora el Fijo que mande el cliente.
    expect(parseCreateMatchdayForm({ ...base, fijoId: TENANT })).toMatchObject({
      ok: true,
      input: { fijoId: null },
    })
  })

  it('campos vacíos no se vuelven cero: faltan', () => {
    expect(parseCreateMatchdayForm({ ...base, maxStarters: '' })).toMatchObject({ ok: false })
    expect(parseCreateMatchdayForm({ ...base, format: '' })).toMatchObject({
      ok: false,
      field: 'format',
    })
    expect(parseCreateMatchdayForm({ ...base, format: '10' })).toMatchObject({
      ok: false,
      field: 'format',
    })
    expect(parseCreateMatchdayForm({ ...base, tenantId: '' })).toMatchObject({
      ok: false,
      field: 'tenantId',
    })
    expect(parseCreateMatchdayForm({ ...base, creatorRole: 'captain' })).toMatchObject({
      ok: false,
    })
  })

  it('un horario que ya pasó no arma', () => {
    vi.useFakeTimers({ now: new Date('2030-01-16T01:00:00Z') })
    expect(parseCreateMatchdayForm(base)).toMatchObject({ ok: false, field: 'time' })
  })
})
