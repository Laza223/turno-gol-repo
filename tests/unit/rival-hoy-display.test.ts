import { describe, expect, it } from 'vitest'
import {
  afterRows,
  fijoPointsLine,
  homeMatchBadge,
  homeMatchState,
  hoyHeadline,
  mainCard,
  myMatchdayRows,
  myPlaceLine,
  playedRows,
  quotaSide,
  turnChangeMessage,
  turnChangeText,
} from '@/modules/rival/hoy-display'
import type { ClubHomeRow } from '@/modules/rival/club-match.types'
import type { Home, HomeFijo, HomeMatch, TurnChange } from '@/modules/rival/hoy.types'
import { venueRequestSchema } from '@/modules/rival/hoy.schema'
import { parseCreateMatchdayForm } from '@/modules/rival/matchday.schema'

// Martes 15 dic 2026, 18:00 ART.
const NOW = new Date('2026-12-15T21:00:00Z')
const art = (day: string, time: string) => new Date(`2026-12-${day}T${time}:00-03:00`)

const match = (over: Partial<HomeMatch> = {}): HomeMatch => ({
  code: 'ABCDEFGHJKMN',
  fijoId: null,
  fijoName: null,
  nameIsCustom: false,
  tenantName: 'Complejo Norte',
  courtName: 'Cancha 2',
  format: 5,
  startsAt: art('15', '21:00'),
  maxStarters: 10,
  startersCount: 8,
  goalkeepersCount: 0,
  myStatus: null,
  myTeam: null,
  bookingState: 'verified',
  moved: false,
  ...over,
})

const fijo = (over: Partial<HomeFijo> = {}): HomeFijo => ({
  id: 'f1',
  name: 'Los del martes',
  nameIsCustom: true,
  weekday: 2,
  localTime: '21:00',
  tenantName: 'Complejo Norte',
  unarmedAt: null,
  rank: 2,
  points: 23,
  dates: 12,
  ...over,
})

const home = (over: Partial<Home> = {}): Home => ({
  matches: [],
  canceled: [],
  pendingResult: null,
  booking: null,
  fijos: [],
  ...over,
})

const booking = {
  bookingId: 'b1',
  startsAt: art('18', '22:00'),
  tenantName: 'Complejo Norte',
  courtName: 'Cancha 1',
  format: 5,
}

const board = {
  id: 'v1',
  startsAt: art('20', '19:00'),
  tenantName: 'Complejo Sur',
  confirmed: 7,
  capacity: 10,
  pending: true,
}

const club = (over: Partial<ClubHomeRow> = {}): ClubHomeRow => ({
  kind: 'match',
  code: 'CLUB',
  startsAt: art('17', '21:00'),
  tenantName: 'Complejo Norte',
  home: { name: 'Potrero' } as ClubHomeRow['home'],
  away: null,
  bookingState: 'verified',
  ...over,
})

describe('la tarjeta principal: lo más cercano', () => {
  const unarmed = fijo({ unarmedAt: art('16', '21:00') })

  it('entre partido, turno sin partido, club y tablón gana el que se juega antes', () => {
    const later = match({ startsAt: art('21', '21:00') })
    const all = home({ matches: [later], booking, fijos: [unarmed] })
    expect(mainCard(all, [board], [club()]).kind).toBe('club')
    expect(mainCard(all, [board]).kind).toBe('booking')
    expect(mainCard(home({ matches: [later] }), [board]).kind).toBe('board')
    expect(mainCard(home({ matches: [match(), later], booking }), [board], [club()])).toMatchObject(
      { kind: 'match', match: match() },
    )
  })

  it('el Fijo sin fecha va solo si no hay otra cosa; sin nada, vacío', () => {
    expect(mainCard(home({ matches: [match()], fijos: [unarmed] })).kind).toBe('match')
    expect(mainCard(home({ fijos: [unarmed] })).kind).toBe('fijo')
    expect(mainCard(home({ fijos: [fijo()] })).kind).toBe('empty')
  })

  it('quien solo tiene un partido de club o uno abierto no ve el vacío', () => {
    expect(mainCard(home(), [], [club()]).kind).toBe('club')
    expect(mainCard(home(), [], [club({ kind: 'playing' })]).kind).toBe('club')
    expect(mainCard(home(), [board]).kind).toBe('board')
    // Un resultado por cargar no es un partido que viene: tiene su cartel.
    expect(mainCard(home(), [], [club({ kind: 'load' })]).kind).toBe('empty')
  })

  it('entre dos Fijos sin fecha, el que se juega antes', () => {
    const card = mainCard(
      home({
        fijos: [
          fijo({ id: 'b', unarmedAt: art('22', '21:00') }),
          fijo({ unarmedAt: art('17', '20:00') }),
        ],
      }),
    )
    expect(card).toMatchObject({ kind: 'fijo', fijo: { id: 'f1' } })
  })
})

describe('textos de Hoy', () => {
  it('el título dice "Hoy" o el día con su número', () => {
    expect(hoyHeadline(art('15', '21:00'), NOW)).toBe('Hoy 21:00')
    expect(hoyHeadline(art('22', '21:00'), NOW)).toBe('Martes\u00a022 21:00')
  })

  it('el día sale del reloj argentino: a las 23:00 ART sigue siendo hoy', () => {
    expect(hoyHeadline(art('15', '23:00'), NOW)).toBe('Hoy 23:00')
  })

  it('lo que va al lado del cupo', () => {
    expect(quotaSide(match())).toEqual({ text: 'Faltan 2', tone: 'amber' })
    expect(quotaSide(match({ startersCount: 9 }))?.text).toBe('Falta 1')
    expect(quotaSide(match({ startersCount: 10 }))?.text).toBe('Completa')
  })

  it('después de "Voy" dice cómo quedé, aunque falte gente', () => {
    expect(myPlaceLine(match())).toBeNull()
    expect(myPlaceLine(match({ myStatus: 'starter' }))).toBe('Vas de titular')
    expect(myPlaceLine(match({ myStatus: 'starter', myTeam: 'bib' }))).toBe(
      'Vas de titular, con pechera',
    )
    expect(myPlaceLine(match({ myStatus: 'bench' }))).toBe('Estás en el banco')
  })

  it('avisa si no hay turno, si cambió, si se canceló o si se está jugando', () => {
    expect(homeMatchState(match())).toBeNull()
    expect(homeMatchState(match({ moved: true }))?.label).toBe('Turno cambiado')
    expect(homeMatchState(match({ bookingState: 'unlinked' }))).toEqual({
      label: 'Sin turno reservado',
      tone: 'amber',
    })
    expect(homeMatchState(match({ bookingState: 'lost' }))?.label).toBe('Turno cancelado')
    expect(homeMatchState(match({ playing: true }))?.label).toBe('Se está jugando')
  })

  it('la etiqueta: nombre propio, Fijo con día y hora, o partido suelto', () => {
    expect(homeMatchBadge(match({ fijoName: 'Los del martes', nameIsCustom: true }))).toBe(
      'Los del martes',
    )
    expect(homeMatchBadge(match({ fijoName: 'Viernes 21:00 · Complejo Norte' }))).toBe(
      'Fijo · Viernes 21:00',
    )
    expect(homeMatchBadge(match())).toBe('Partido suelto')
  })

  it('"Después" junta mis otros partidos con los del tablón, por fecha', () => {
    const rows = afterRows(
      home({
        matches: [match(), match({ code: 'B', startsAt: art('24', '20:00'), startersCount: 6 })],
      }),
      [board],
    )
    expect(rows.map((r) => [r.href, r.detail, r.note, r.pending])).toEqual([
      ['/rival/partido/v1', 'Complejo Sur · 7 de 10', 'Pedido enviado', false],
      ['/rival/p/B', 'Complejo Norte · 6 de 10', 'Te falta confirmar', true],
    ])
  })

  it('"Después" no pierde el turno sin partido ni el Fijo sin fecha', () => {
    const rows = afterRows(
      home({ matches: [match()], booking, fijos: [fijo({ unarmedAt: art('22', '21:00') })] }),
      [],
    )
    expect(rows.map((r) => [r.href, r.note])).toEqual([
      ['/rival/armar?reserva=b1', 'Turno reservado · Falta armar el partido'],
      ['/rival/armar?fijo=f1', 'Falta armar la fecha'],
    ])
  })

  it('puntos y fechas en singular', () => {
    expect(fijoPointsLine({ points: 23, dates: 12 })).toBe('23 puntos en 12 fechas')
    expect(fijoPointsLine({ points: 1, dates: 1 })).toBe('1 punto en 1 fecha')
  })
})

describe('el aviso de cambio de turno', () => {
  const moved: TurnChange = {
    kind: 'moved',
    seenStartsAt: art('22', '21:00'),
    seenCourtName: 'Cancha 2',
    startsAt: art('22', '22:00'),
    courtId: 'c3',
    courtName: 'Cancha 3',
    format: 5,
    formatChanged: false,
  }

  it('movido el mismo día: dice antes y ahora', () => {
    expect(turnChangeText(moved, true).body).toBe(
      'Era a las 21:00 en la Cancha 2. Ahora es a las 22:00 en la Cancha 3. Los que se anotaron siguen anotados.',
    )
  })

  it('cambia de día y de formato: los dice; un nombre de cancha propio va sin artículo', () => {
    const body = turnChangeText(
      {
        ...moved,
        startsAt: art('23', '21:00'),
        courtName: 'La Bombonera',
        format: 7,
        formatChanged: true,
      },
      false,
    ).body
    expect(body).toContain('Ahora es el miércoles 23 a las 21:00 en La Bombonera.')
    expect(body).toContain('La cancha nueva es de Fútbol 7.')
  })

  it('cancelado: no le echa la culpa al complejo si canceló el jugador, y nombra la tabla solo en un Fijo', () => {
    const canceled: TurnChange = { kind: 'canceled', startsAt: art('22', '21:00'), byPlayer: false }
    expect(turnChangeText(canceled, true).title).toBe('El complejo canceló el turno')
    expect(turnChangeText(canceled, true).body).toContain('La tabla y el historial')
    expect(turnChangeText({ ...canceled, byPlayer: true }, false).title).toBe('Se canceló el turno')
    expect(turnChangeText(canceled, false).body).not.toContain('tabla')
  })

  it('cancelado, el mensaje al grupo dice "del martes"', () => {
    const msg = turnChangeMessage(
      { kind: 'canceled', startsAt: art('22', '21:00'), byPlayer: false },
      'Complejo Norte',
      'https://x/y',
    )
    expect(msg).toContain('se canceló el turno del martes 22 a las 21:00 en Complejo Norte.')
  })

  it('el mensaje al grupo lleva cuándo, dónde y el link', () => {
    expect(turnChangeMessage(moved, 'Complejo Norte', 'https://x/y')).toBe(
      'Ojo: cambió el turno. Ahora es el martes 22 a las 22:00 en Complejo Norte, Cancha 3. Los anotados siguen anotados.\nhttps://x/y',
    )
  })
})

describe('"Pedí tu cancha": lo que se acepta', () => {
  const ok = {
    venueName: ' La Redonda ',
    city: 'Luján',
    instagram: '@laredonda',
    frequency: 'weekly',
  }

  it('recorta y saca el @', () => {
    expect(venueRequestSchema.parse(ok)).toEqual({
      venueName: 'La Redonda',
      city: 'Luján',
      instagram: 'laredonda',
      frequency: 'weekly',
    })
    expect(venueRequestSchema.safeParse({ ...ok, instagram: '' }).success).toBe(true)
  })

  it.each([
    [{ venueName: 'x' }, 'Escribí el complejo.'],
    [{ city: '' }, 'Escribí la localidad.'],
    [{ instagram: 'https://instagram.com/x' }, 'Revisá el Instagram: va solo el usuario.'],
  ])('rechaza %j', (over, message) => {
    const res = venueRequestSchema.safeParse({ ...ok, ...over })
    expect(res.success ? null : res.error.issues[0]!.message).toBe(message)
  })
})

describe('Mis partidos, con los nuevos', () => {
  const home = { matches: [], pendingResult: null, booking: null, fijos: [] }
  const at = new Date('2026-12-20T00:00:00Z')

  it('el cancelado sale y dice que se canceló', () => {
    const canceled = [
      {
        code: 'AAA',
        startsAt: at,
        tenantName: 'Complejo Norte',
        fijoName: null,
        nameIsCustom: false,
      },
    ]
    expect(myMatchdayRows({ ...home, canceled }, [])).toEqual([
      {
        href: '/rival/p/AAA',
        startsAt: at,
        detail: 'Complejo Norte',
        note: 'Se canceló',
        pending: false,
      },
    ])
  })

  it('los jugados quedan, sin repetir el que se está jugando', () => {
    const played = ['AAA', 'BBB'].map((code) => ({ code, startsAt: at, tenantName: 'Norte' }))
    const current = [
      { href: '/rival/p/AAA', startsAt: at, detail: '', note: 'Se está jugando', pending: false },
    ]
    expect(playedRows(played, current).map((r) => r.href)).toEqual(['/rival/p/BBB'])
  })
})

describe('armar en otro horario: la marca del form', () => {
  const raw = {
    kind: 'fijo',
    creatorRole: 'field',
    fijoId: '00000000-0000-4000-8000-000000000001',
    tenantId: '00000000-0000-4000-8000-000000000002',
    date: '2099-01-05',
    time: '22:00',
    format: '5',
    maxStarters: '10',
  }
  const flag = (extra: Record<string, string>) => {
    const res = parseCreateMatchdayForm({ ...raw, ...extra })
    return res.ok ? res.input.otherSlot : null
  }

  it('solo con otherSlot=1', () => {
    expect(flag({})).toBe(false)
    expect(flag({ otherSlot: '1' })).toBe(true)
  })
})
