import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  addGuestSchema,
  gridNameSchema,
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

  it('rotando el arco nadie queda de arquero', () => {
    const parse = (extra: Record<string, unknown>) =>
      parseCreateMatchdayForm({ ...base, rotatingGoal: '1', ...extra })
    expect(parse({ creatorRole: 'goalkeeper' })).toMatchObject({
      ok: true,
      input: { creatorRole: 'field', rotatingGoal: true },
    })
    const keeper = JSON.stringify([{ name: 'Fede', goalkeeper: true }])
    expect(parse({ list: keeper })).toMatchObject({ ok: false, field: 'list' })
    expect(parse({ rotatingGoal: '0' })).toMatchObject({ input: { rotatingGoal: false } })
    const none = parseCreateMatchdayForm(base)
    expect(none.ok && none.input.rotatingGoal).toBeUndefined()
  })

  it('la lista pegada: solo nombres, y nunca más de los que entran', () => {
    const list = (...names: string[]) =>
      JSON.stringify(names.map((name) => ({ name, goalkeeper: false })))
    const parse = (extra: Record<string, unknown>) => parseCreateMatchdayForm({ ...base, ...extra })
    const ok = parse({ list: list('Fede', 'Juan P') })
    expect(ok.ok && ok.input.list).toEqual([
      { name: 'Fede', goalkeeper: false },
      { name: 'Juan P', goalkeeper: false },
    ])
    const none = parse({})
    expect(none.ok && none.input.list).toEqual([])
    // Con F5 y jugando yo, entran 9; si no juego, 10.
    const ten = list(...'ABCDEFGHIJ')
    expect(parse({ list: ten })).toMatchObject({ ok: false, field: 'list' })
    expect(parse({ list: ten, creatorRole: 'none' }).ok).toBe(true)
    for (const bad of [
      'Fede 3515551234',
      'fede@mail.com',
      'Fede no paga nunca',
      '  ',
      'x'.repeat(19),
    ]) {
      expect(parse({ list: list(bad) }), bad).toMatchObject({ ok: false, field: 'list' })
    }
    expect(parse({ list: '{roto' })).toMatchObject({ ok: false, field: 'list' })
    const gks = JSON.stringify(['A', 'B'].map((name) => ({ name, goalkeeper: true })))
    expect(parse({ list: gks }).ok).toBe(true)
    expect(parse({ list: gks, creatorRole: 'goalkeeper' })).toMatchObject({ ok: false })
  })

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

describe('invitado (CHECK rival_md_entries_guest_name_check y guest_shape)', () => {
  it('recorta el nombre y acepta 1 a 18; vínculo y puesto cerrados', () => {
    expect(
      addGuestSchema.parse({ name: ' Rahul ', relation: 'family', role: 'goalkeeper' }),
    ).toEqual({ name: 'Rahul', relation: 'family', role: 'goalkeeper' })
    expect(
      addGuestSchema.safeParse({ name: 'X'.repeat(18), relation: 'guest', role: 'field' }).success,
    ).toBe(true)
  })
  it('vacío, largo, con control, vínculo o puesto inventado: no', () => {
    for (const bad of [
      { name: '  ', relation: 'friend', role: 'field' },
      { name: 'X'.repeat(19), relation: 'friend', role: 'field' },
      { name: 'Ra\nhul', relation: 'friend', role: 'field' },
      { name: 'Rahul', relation: 'novio', role: 'field' },
      { name: 'Rahul', relation: 'friend', role: 'dt' },
      // Solo caracteres invisibles (U+200B): pasaría el CHECK y dejaría la ficha en blanco.
      { name: '\u200b\u200b', relation: 'friend', role: 'field' },
    ]) {
      expect(addGuestSchema.safeParse(bad).success).toBe(false)
    }
  })
})

describe('turno de la grilla al armar (Sprint 2)', () => {
  const base = {
    kind: 'casual',
    creatorRole: 'field',
    tenantId: TENANT,
    date: '2030-01-15',
    time: '21:00',
    format: '5',
    maxStarters: '10',
  }
  const COURT = '4f2b8c1e-5d4a-4e6f-9a7b-0c1d2e3f4a5b'

  it('sin linkMode, sin vínculo; con linkMode=grid, la cancha y el nombre escrito', () => {
    expect(parseCreateMatchdayForm(base)).toMatchObject({ ok: true, input: { gridLink: null } })
    expect(
      parseCreateMatchdayForm({
        ...base,
        linkMode: 'grid',
        linkCourtId: COURT,
        linkName: ' Lucho Paz ',
      }),
    ).toMatchObject({ ok: true, input: { gridLink: { courtId: COURT, name: 'Lucho Paz' } } })
    // Sin cancha ni nombre: vincula por el nombre de la cuenta (si hay uno solo).
    expect(parseCreateMatchdayForm({ ...base, linkMode: 'grid' })).toMatchObject({
      ok: true,
      input: { gridLink: { courtId: null, name: null } },
    })
  })

  it('con turno encontrado acepta F10 (sale de la cancha); sin turno, no', () => {
    const f10 = { ...base, format: '10', maxStarters: '20' }
    expect(parseCreateMatchdayForm(f10)).toMatchObject({ ok: false, field: 'format' })
    expect(parseCreateMatchdayForm({ ...f10, linkMode: 'grid', linkCourtId: COURT })).toMatchObject(
      {
        ok: true,
        input: { format: 10 },
      },
    )
  })

  it('cancha que no es uuid o nombre fuera de tope: rechaza', () => {
    expect(parseCreateMatchdayForm({ ...base, linkMode: 'grid', linkCourtId: 'x' })).toMatchObject({
      ok: false,
    })
    expect(
      parseCreateMatchdayForm({ ...base, linkMode: 'grid', linkName: 'uno dos tres cuatro' }),
    ).toMatchObject({ ok: false, field: 'linkName' })
  })

  it('con reserva propia el vínculo de la grilla no aplica', () => {
    const r = parseCreateMatchdayForm({
      ...base,
      bookingId: COURT,
      linkMode: 'grid',
      linkName: 'Lucho',
    })
    expect(r).toMatchObject({ ok: true, input: { gridLink: null } })
  })

  it.each([
    ['Lucho', false], // falta el apellido (migr. 146)
    ['Nico Pérez', true],
    ['Al Pérez', false], // cuenta una sola palabra de 3+ letras
    ['Juan Pedro Pérez', true],
    ['Juan Pedro de Pérez', false], // 4 palabras
    ['x'.repeat(41), false],
    ['Al', false], // ninguna palabra de 3+ letras
    ['   ', false],
  ])('gridNameSchema("%s") → %s', (v, ok) => {
    expect(gridNameSchema.safeParse(v).success).toBe(ok)
  })
})
