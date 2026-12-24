import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import sharp from 'sharp'

vi.mock('@/lib/sentry', () => ({ captureException: vi.fn() }))
vi.mock('@/modules/rival/rival.flags', () => ({ isMatchdayEnabled: vi.fn() }))
vi.mock('@/modules/auth/auth.middleware', () => ({ extractAuthUser: vi.fn() }))
vi.mock('@/modules/players/terms-gate', () => ({ needsTermsAcceptance: vi.fn() }))
vi.mock('@/shared/rate-limit/route-guard', () => ({ guard: vi.fn() }))
vi.mock('@/modules/rival/card.service', () => ({ getMyCard: vi.fn() }))
// El dibujo real está en `rival-result-card-render.test.ts`: junto con `sharp` en el mismo hilo de
// Vitest tiraba abajo el proceso en Windows.
vi.mock('@/lib/rival-result-image/render', () => ({ renderPlayerCardPng: vi.fn() }))

import { GET as fotoGET } from '@/app/api/player/rival/carta/foto/route'
import { GET as soloGET } from '@/app/api/player/rival/carta/solo/route'
import { loadPlayerPhoto, ownPhotoUrl } from '@/lib/rival-result-image/player-photo'
import { renderPlayerCardPng } from '@/lib/rival-result-image/render'
import { extractAuthUser } from '@/modules/auth/auth.middleware'
import { needsTermsAcceptance } from '@/modules/players/terms-gate'
import { cardStats, nicknameScale, playedText } from '@/modules/rival/card-display'
import { buildPlayerCardModel } from '@/modules/rival/card-image'
import { getMyCard } from '@/modules/rival/card.service'
import type { PlayerCard } from '@/modules/rival/card.types'
import { isAllowedNickname } from '@/modules/rival/name-filter'
import { isMatchdayEnabled } from '@/modules/rival/rival.flags'
import { RIVAL_CARD_TERMS_VERSION } from '@/modules/rival/rival-terms'
import { guard } from '@/shared/rate-limit/route-guard'

const BASE = 'https://img.turnogol.app'
const PHOTO = `${BASE}/rival/avatars/0b6f0a0e-0000-4000-8000-000000000001.webp`

const CARD: PlayerCard = {
  nickname: 'Nico',
  termsVersion: RIVAL_CARD_TERMS_VERSION,
  position: 'forward',
  photoUrl: PHOTO,
  questionnaireDone: true,
  played: 14,
  wins: 9,
  goals: 5,
  figuras: 3,
  weeks: 6,
  club: {
    name: 'Deportivo Potrero',
    number: 10,
    look: { initials: 'DP', shield: 'swiss', pattern: 'sash', colorA: 'blue', colorB: 'yellow' },
  },
  album: {
    face: null,
    pinned: ['figura'],
    badges: ['figura', 'debut'],
    frame: 'starter',
    newFrame: null,
    progress: { played: 14, goals: 5, organized: 2, venues: 1, winRun: 1, clubGames: 0 },
  },
}

const webp = async () =>
  Uint8Array.from(
    await sharp({ create: { width: 512, height: 512, channels: 3, background: '#c02020' } })
      .webp()
      .toBuffer(),
  )

function stubFetch(impl: () => Promise<Response>) {
  const spy = vi.fn((_url: string, _init?: RequestInit) => impl())
  vi.stubGlobal('fetch', spy)
  return spy
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubEnv('R2_PUBLIC_BASE_URL', BASE)
  vi.mocked(isMatchdayEnabled).mockResolvedValue(true)
  vi.mocked(extractAuthUser).mockResolvedValue({
    type: 'player',
    playerId: 'p1',
    email: 'j@test.local',
  } as never)
  vi.mocked(needsTermsAcceptance).mockResolvedValue(false)
  vi.mocked(guard).mockResolvedValue(null)
  vi.mocked(getMyCard).mockResolvedValue(CARD)
  vi.mocked(renderPlayerCardPng).mockResolvedValue(new ArrayBuffer(8))
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('qué muestra la Carta', () => {
  it('lo que está en cero no aparece y las semanas, desde 2', () => {
    const labels = (t: Partial<PlayerCard>) =>
      cardStats({ played: 0, wins: 0, goals: 0, figuras: 0, weeks: 0, ...t }).map((s) => s.label)
    expect(labels({})).toEqual([])
    expect(labels({ played: 1, weeks: 1 })).toEqual(['Partido'])
    expect(labels({ played: 2, wins: 1, weeks: 2 })).toEqual([
      'Partidos',
      'Ganado',
      'Semanas seguidas',
    ])
    expect(labels({ played: 9, wins: 2, goals: 4, figuras: 1, weeks: 3 })).toEqual([
      'Partidos',
      'Ganados',
      'Goles',
      'Figura',
      'Semanas seguidas',
    ])
  })

  it('"Jugó N partidos" del postulado, solo si jugó', () => {
    expect([null, 0, 1, 11].map(playedText)).toEqual([
      null,
      null,
      'Jugó 1 partido',
      'Jugó 11 partidos',
    ])
  })

  it('el apodo se achica recién cuando no entra', () => {
    expect(nicknameScale('Nico')).toBe(1)
    expect(nicknameScale('Lucho Benítez')).toBeLessThan(1)
    expect(nicknameScale('MWMWMWMWMWMWMWMWMW')).toBeGreaterThan(0.3)
  })
})

describe('filtro del apodo', () => {
  it.each(['Jo', 'Gil', 'El Gil', 'Nico 10', 'Tano', 'Ñato', 'Computadora'])('pasa %s', (n) => {
    expect(isAllowedNickname(n)).toBe(true)
  })
  it.each(['Puto', 'El P.u.t.o', 'Forro', '1155443322', 'nico@mail.com', 'wa.me/54911'])(
    'no pasa %s',
    (n) => {
      expect(isAllowedNickname(n)).toBe(false)
    },
  )
})

describe('la foto para la imagen', () => {
  it('solo la nuestra: mismo origen y carpeta de fotos de jugador', async () => {
    const fetchSpy = stubFetch(async () => new Response(await webp()))
    for (const url of [
      null,
      '',
      'https://lh3.googleusercontent.com/a/foto',
      'http://img.turnogol.app/rival/avatars/a.webp',
      `${BASE}/t1/logo.webp`,
      `${BASE}/rival/avatars/../../t1/logo.webp`,
      'https://img.turnogol.app.evil.com/rival/avatars/a.webp',
      'http://169.254.169.254/rival/avatars/a.webp',
    ]) {
      expect(ownPhotoUrl(url)).toBeNull()
      expect(await loadPlayerPhoto(url)).toBeNull()
    }
    expect(fetchSpy).not.toHaveBeenCalled()
    // Control: la propia sí, sin seguir redirecciones, y se vuelve a pedir cada vez.
    expect(await loadPlayerPhoto(PHOTO)).toMatch(/^data:image\/png;base64,/)
    await loadPlayerPhoto(PHOTO)
    expect(fetchSpy).toHaveBeenCalledTimes(2)
    expect(fetchSpy.mock.calls[0]![1]).toMatchObject({ redirect: 'error' })
  })

  it('pesada, con error o caída: null, sin lanzar', async () => {
    let pulled = 0
    stubFetch(
      async () =>
        // Sin `content-length` y sin fin: hay que cortar mientras se lee.
        new Response(
          new ReadableStream({
            pull(c) {
              pulled++
              c.enqueue(new Uint8Array(256 * 1024))
            },
          }),
        ),
    )
    expect(await loadPlayerPhoto(PHOTO)).toBeNull()
    expect(pulled).toBeLessThan(15)
    stubFetch(async () => new Response('no', { status: 404 }))
    expect(await loadPlayerPhoto(PHOTO)).toBeNull()
    stubFetch(async () => {
      throw new TypeError('fetch failed')
    })
    expect(await loadPlayerPhoto(PHOTO)).toBeNull()
  })
})

describe('/api/player/rival/carta', () => {
  const drawn = () => vi.mocked(renderPlayerCardPng).mock.lastCall![0]

  it('con foto la dibuja; "solo" ni la pide; si falla, sale la inicial y lo avisa', async () => {
    const fetchSpy = stubFetch(async () => new Response(await webp()))
    const withPhoto = await fotoGET()
    expect(withPhoto.status).toBe(200)
    expect(withPhoto.headers.get('X-Rival-Photo')).toBe('ok')
    expect(withPhoto.headers.get('Cache-Control')).toBe('private, no-store')
    expect(drawn().photo).toMatch(/^data:image\/png;base64,/)

    fetchSpy.mockClear()
    const solo = await soloGET()
    expect(fetchSpy).not.toHaveBeenCalled()
    expect(solo.headers.get('X-Rival-Photo')).toBeNull()
    expect(drawn().photo).toBeNull()

    stubFetch(async () => new Response('no', { status: 500 }))
    const failed = await fotoGET()
    expect(failed.status).toBe(200)
    expect(failed.headers.get('X-Rival-Photo')).toBe('missing')
    expect(drawn()).toMatchObject({ photo: null, initial: 'N' })
  })

  it('con una cara dibujada no pide la foto: sale la cara', async () => {
    const fetchSpy = stubFetch(async () => new Response(await webp()))
    vi.mocked(getMyCard).mockResolvedValue({ ...CARD, album: { ...CARD.album, face: 'cap' } })
    await fotoGET()
    expect(fetchSpy).not.toHaveBeenCalled()
    expect(drawn()).toMatchObject({
      photo: null,
      ribbon: { text: 'Titular' },
      art: { face: expect.stringContaining('face-cap.svg'), badges: [expect.any(String)] },
    })
  })

  it.each([
    ['lista vacía', 404, () => vi.mocked(isMatchdayEnabled).mockResolvedValue(false)],
    ['sin sesión', 401, () => vi.mocked(extractAuthUser).mockResolvedValue(null)],
    [
      'sesión de complejo',
      401,
      () => vi.mocked(extractAuthUser).mockResolvedValue({ type: 'staff' } as never),
    ],
    ['términos', 403, () => vi.mocked(needsTermsAcceptance).mockResolvedValue(true)],
    [
      'reglas viejas',
      403,
      () =>
        vi.mocked(getMyCard).mockResolvedValue({ ...CARD, termsVersion: 'rival-fase1-2026-12-20' }),
    ],
    [
      'tope',
      429,
      () => vi.mocked(guard).mockResolvedValue(new Response(null, { status: 429 }) as never),
    ],
    ['sin carta', 404, () => vi.mocked(getMyCard).mockResolvedValue(null)],
    ['sin partidos', 404, () => vi.mocked(getMyCard).mockResolvedValue({ ...CARD, played: 0 })],
    ['error', 500, () => vi.mocked(getMyCard).mockRejectedValue(new Error('x'))],
  ])('%s → %i, y tampoco se guarda en caché', async (_name, status, arrange) => {
    arrange()
    for (const GET of [soloGET, fotoGET]) {
      const res = await GET()
      expect(res.status).toBe(status)
      expect(res.headers.get('Cache-Control')).toBe('private, no-store')
    }
    // Siempre la de la sesión.
    for (const [id] of vi.mocked(getMyCard).mock.calls) expect(id).toBe('p1')
  })

  it('un apodo sin letras que las fuentes tengan sale como "Jugador"', () => {
    const model = buildPlayerCardModel({ ...CARD, nickname: '🔥', club: null }, null)
    expect(model.nickname).toBe('Jugador')
  })
})
