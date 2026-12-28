/**
 * Suspensión en RIVAL (migr. 146): toda Server Action de RIVAL la mira antes de escribir. Las únicas
 * que la saltean son las de irse, cancelar, dejar de recibir y leer. Una acción nueva que no esté en
 * esta lista hace fallar la prueba: hay que decidir de qué lado va.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const STOP = 'suspendida'
const h = vi.hoisted(() => ({ stop: vi.fn() }))

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', () => ({ redirect: vi.fn(), unstable_rethrow: vi.fn() }))
vi.mock('@/lib/sentry', () => ({ captureException: vi.fn(), captureMessage: vi.fn() }))
vi.mock('@/modules/auth/auth.middleware', () => ({
  extractAuthUser: vi.fn(async () => ({ type: 'player', playerId: 'p1', email: 'p1@x.test' })),
}))
vi.mock('@/modules/players/terms-gate', () => ({ requireAcceptedTerms: vi.fn() }))
vi.mock('@/shared/rate-limit', () => ({ enforce: vi.fn(async () => ({ ok: true })) }))
vi.mock('@/shared/db/client', () => ({ getWorkerDb: vi.fn(), getDb: vi.fn() }))
vi.mock('@/modules/rival/rival.flags', () => ({
  isRivalEnabled: vi.fn(async () => true),
  isMatchdayEnabled: vi.fn(async () => true),
  isRivalClubEnabled: vi.fn(async () => true),
  isMatchdayPublic: vi.fn(() => true),
  canCreateAnyMatchday: vi.fn(() => true),
}))
vi.mock('@/modules/rival/suspension.service', () => ({ suspensionStop: h.stop }))
// Con las reglas al día (sin carta), para que lo único que corte sea la suspensión.
vi.mock('@/modules/rival/matchday.service')
vi.mock('@/modules/rival/rival.service')
vi.mock('@/modules/rival/rival-alerts.service')
vi.mock('@/modules/rival/search.service')
vi.mock('@/modules/rival/safety.service')
vi.mock('@/modules/rival/club.service')
vi.mock('@/modules/rival/club-match.service')
vi.mock('@/modules/rival/fijo.service')
vi.mock('@/modules/rival/hoy.service')
vi.mock('@/modules/rival/card.service')
vi.mock('@/modules/players/player-photo.service')

import { getRivalCard } from '@/modules/rival/fijo.service'
import * as v1 from '@/app/(player)/rival/actions'
import * as club from '@/app/(player)/rival/club-actions'
import * as clubMatch from '@/app/(player)/rival/club-match-actions'
import * as fijo from '@/app/(player)/rival/fijo-actions'
import * as hoy from '@/app/(player)/rival/hoy-actions'
import * as matchday from '@/app/(player)/rival/matchday-actions'
import * as photo from '@/app/(player)/rival/photo-actions'
import * as safety from '@/app/(player)/rival/safety-actions'
import * as search from '@/app/(player)/rival/search-actions'

const U = '3f2b8c1e-5d4a-4b6f-9a7e-1c2d3e4f5a6b'
const CODE = 'ABCDEFGHJKMN'
const fd = () => new FormData()

/** Irse, cancelar, dejar de recibir, y leer. */
const ALLOWED = [
  'leaveMatchAction',
  'cancelMatchAction',
  'unpublishFromBoardAction',
  'unsubscribeMyRivalAlertAction',
  // Un toque desde el mail, sin sesión.
  'unsubscribeRivalAlertAction',
  'removeRivalPhotoAction',
  'personInfoAction',
  'unblockPersonAction',
  // Cerrar un festejo no suma nada.
  'cardSeenAction',
  // Cuidarse: también suspendido.
  'blockPersonAction',
  'reportPersonAction',
  'closeSearchAction',
  'withdrawApplicationAction',
  'leaveClubAction',
  'leaveClubMatchAction',
  'cancelClubMatchAction',
  'leaveFijoAction',
  'loadFijoHistoryAction',
  'unlinkBookingAction',
  'leaveMatchdayAction',
  'cancelMatchdayAction',
  'removeGuestAction',
].sort()

/** Datos válidos donde la acción valida antes del guard. */
const ARGS: Record<string, unknown[]> = {
  setClubNumberAction: [U, 9],
  renameClubAction: [U, 'Los Pumas del Sur', 'LPS'],
  setClubVisualAction: [
    U,
    { shield: 'swiss', pattern: 'solid', colorA: 'blue', colorB: 'yellow', homeTenantId: null },
  ],
  setClubRoleAction: [U, U, 'vice'],
  removeClubMemberAction: [U, U],
  rotateClubInviteAction: [U],
  pauseClubInviteAction: [U, true],
  checkClubNameAction: ['Los Pumas del Sur'],
  foundClubAction: [
    {
      name: 'Los Pumas del Sur',
      initials: 'LPS',
      shield: 'swiss',
      pattern: 'solid',
      colorA: 'blue',
      colorB: 'yellow',
      homeTenantId: null,
      number: 9,
    },
  ],
  joinClubAction: ['A'.repeat(32), 9],
  renameFijoAction: [U, 'Los jueves'],
  setFijoSlotAction: [U, 4, '21:00'],
}

const MODULES = { v1, club, clubMatch, fijo, hoy, matchday, photo, safety, search }
const ACTIONS = Object.values(MODULES).flatMap((m) =>
  Object.entries(m).filter(
    (e): e is [string, (...a: unknown[]) => Promise<unknown>] =>
      e[0].endsWith('Action') && typeof e[1] === 'function',
  ),
)

beforeEach(() => {
  h.stop.mockReset().mockResolvedValue(STOP)
  vi.mocked(getRivalCard).mockResolvedValue(null)
})

describe('una cuenta suspendida', () => {
  it('hay acciones para recorrer', () => {
    expect(ACTIONS.length).toBeGreaterThan(50)
  })

  it('no hace nada, salvo irse, cancelar, dejar de recibir y leer', async () => {
    const passed: string[] = []
    for (const [name, action] of ACTIONS) {
      h.stop.mockClear()
      const res = await action(...(ARGS[name] ?? [CODE, fd(), fd()])).catch((err: unknown) => err)
      const stopped = h.stop.mock.calls.length > 0
      if (stopped) {
        expect(res, name).toMatchObject({ success: false, error: STOP })
      } else {
        passed.push(name)
      }
    }
    expect(passed.sort()).toEqual(ALLOWED)
  })
})
