import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/sentry', () => ({ captureException: vi.fn() }))
vi.mock('@/modules/staff/guards', () => ({ requireOperatorStaff: vi.fn() }))
vi.mock('@/modules/auth/auth.middleware', () => ({ extractAuthUser: vi.fn() }))
vi.mock('@/modules/auth/impersonation.server', () => ({ getImpersonationSession: vi.fn() }))
vi.mock('@/modules/players/terms-gate', () => ({ requireAcceptedTerms: vi.fn() }))
vi.mock('@/modules/tenants/public.service', () => ({ getPublicTenant: vi.fn() }))
vi.mock('@/modules/match-calls/match-call.flags', () => ({ isMatchCallsEnabled: vi.fn() }))
vi.mock('@/modules/match-calls/match-call.service', () => ({
  closeMatchCall: vi.fn(),
  closeMatchCallAsRequester: vi.fn(),
  getMatchCallDetail: vi.fn(),
  joinMatchCall: vi.fn(),
  leaveMatchCall: vi.fn(),
  matchCallPath: (slug: string, id: string) => `/${slug}/se-busca/${id}`,
  publishMatchCall: vi.fn(),
  removeRequesterNumber: vi.fn(),
}))
vi.mock('@/shared/db/client', () => ({
  withTenantContext: (_id: string, fn: (tx: unknown) => unknown) => fn({}),
}))
vi.mock('@/shared/rate-limit', () => ({ enforce: vi.fn() }))
vi.mock('@/shared/rate-limit/server-action', () => ({ adminRateLimited: vi.fn() }))
vi.mock('@/shared/security/match-call-token', () => ({ verifyMatchCallToken: vi.fn() }))
vi.mock('@/shared/observability/breadcrumbs', () => ({ track: { matchCall: vi.fn() } }))

import {
  closeMatchCallAction,
  getMatchCallDetailAction,
  publishMatchCallAction,
  trackMatchCallShareAction,
} from '@/app/(admin)/grilla/match-call-actions'
import {
  closeOwnMatchCallAction,
  joinMatchCallAction,
  leaveMatchCallAction,
  removeOwnNumberAction,
} from '@/app/(public)/[slug]/se-busca/[id]/actions'
import { extractAuthUser } from '@/modules/auth/auth.middleware'
import { getImpersonationSession } from '@/modules/auth/impersonation.server'
import { MatchCallError } from '@/modules/match-calls/match-call.errors'
import { isMatchCallsEnabled } from '@/modules/match-calls/match-call.flags'
import * as service from '@/modules/match-calls/match-call.service'
import { requireOperatorStaff } from '@/modules/staff/guards'
import { getPublicTenant } from '@/modules/tenants/public.service'
import { track } from '@/shared/observability/breadcrumbs'
import { enforce } from '@/shared/rate-limit'
import { adminRateLimited } from '@/shared/rate-limit/server-action'
import { verifyMatchCallToken } from '@/shared/security/match-call-token'

const TENANT = { id: '11111111-1111-4111-8111-111111111111', slug: 'la-redonda' }
const ID = '22222222-2222-4222-8222-222222222222'
const INPUT = { bookingId: ID, kind: 'rival', playersWanted: null, phone: '' }

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(requireOperatorStaff).mockResolvedValue({
    ok: true,
    tenant: TENANT,
    user: { staffUserId: 'staff-1' },
  } as never)
  vi.mocked(isMatchCallsEnabled).mockResolvedValue(true)
  vi.mocked(adminRateLimited).mockResolvedValue(null as never)
  vi.mocked(getImpersonationSession).mockResolvedValue(null)
  vi.mocked(service.publishMatchCall).mockResolvedValue({ id: ID, created: true })
  vi.mocked(service.getMatchCallDetail).mockResolvedValue({ call: null } as never)
  vi.mocked(service.closeMatchCall).mockResolvedValue(true)
  vi.mocked(service.closeMatchCallAsRequester).mockResolvedValue(true)
  vi.mocked(extractAuthUser).mockResolvedValue({ type: 'player', playerId: 'player-1' } as never)
  vi.mocked(enforce).mockResolvedValue({ ok: true } as never)
  vi.mocked(getPublicTenant).mockResolvedValue(TENANT as never)
  vi.mocked(verifyMatchCallToken).mockReturnValue(true)
})

describe('desde el panel', () => {
  it('publica con el complejo y la persona de la sesión, no con los del input', async () => {
    const res = await publishMatchCallAction({ ...INPUT, tenantId: 'otro' })
    expect(res.success).toBe(true)
    expect(service.publishMatchCall).toHaveBeenCalledWith(TENANT.id, 'staff-1', INPUT, {})
    expect(track.matchCall).toHaveBeenCalledWith('match_call.published', {
      tenantId: TENANT.id,
      kind: 'rival',
    })
  })

  it('un segundo toque no cuenta dos avisos', async () => {
    vi.mocked(service.publishMatchCall).mockResolvedValue({ id: ID, created: false })
    expect((await publishMatchCallAction(INPUT)).success).toBe(true)
    expect(track.matchCall).not.toHaveBeenCalled()
  })

  it('muestra el motivo del rechazo y no se come un error inesperado', async () => {
    const known = new MatchCallError('match_call_booking')
    vi.mocked(service.publishMatchCall).mockRejectedValueOnce(known)
    expect(await publishMatchCallAction(INPUT)).toEqual({ success: false, error: known.message })
    vi.mocked(service.publishMatchCall).mockRejectedValueOnce(new Error('se cayó la base'))
    await expect(publishMatchCallAction(INPUT)).rejects.toThrow('se cayó la base')
  })

  it.each([
    [
      'sin permiso',
      () => vi.mocked(requireOperatorStaff).mockResolvedValue({ ok: false, error: 'No' } as never),
    ],
    ['apagado', () => vi.mocked(isMatchCallsEnabled).mockResolvedValue(false)],
    ['muy seguido', () => vi.mocked(adminRateLimited).mockResolvedValue('Esperá' as never)],
  ])('%s: ninguna acción toca nada', async (_name, arrange) => {
    arrange()
    const results = [
      await publishMatchCallAction(INPUT),
      await closeMatchCallAction(ID),
      await trackMatchCallShareAction('share'),
    ]
    expect(results.map((r) => r.success)).toEqual([false, false, false])
    expect(service.publishMatchCall).not.toHaveBeenCalled()
    expect(service.closeMatchCall).not.toHaveBeenCalled()
    expect(track.matchCall).not.toHaveBeenCalled()
  })

  it('con la prueba vencida no publica, pero cierra y ve lo publicado', async () => {
    await publishMatchCallAction(INPUT)
    expect(requireOperatorStaff).toHaveBeenLastCalledWith(undefined)
    await closeMatchCallAction(ID)
    expect(requireOperatorStaff).toHaveBeenLastCalledWith({ allowExpired: true })
    await getMatchCallDetailAction(ID)
    expect(requireOperatorStaff).toHaveBeenLastCalledWith({ allowExpired: true })
  })

  it('cerrar es idempotente y solo cuenta la primera vez', async () => {
    expect(await closeMatchCallAction(ID)).toEqual({ success: true })
    vi.mocked(service.closeMatchCall).mockResolvedValue(false)
    expect(await closeMatchCallAction(ID)).toEqual({ success: true })
    expect(track.matchCall).toHaveBeenCalledTimes(1)
  })

  it('impersonando funciona pero no se mide', async () => {
    vi.mocked(getImpersonationSession).mockResolvedValue({ systemAdminId: 'sa' } as never)
    await publishMatchCallAction(INPUT)
    await closeMatchCallAction(ID)
    await trackMatchCallShareAction('link')
    expect(track.matchCall).not.toHaveBeenCalled()
  })
})

describe('quien se suma', () => {
  it('se anota con la cuenta de la sesión y se mide sin identificarlo', async () => {
    expect(await joinMatchCallAction(TENANT.slug, ID)).toEqual({ success: true })
    expect(service.joinMatchCall).toHaveBeenCalledWith('player-1', ID)
    expect(track.matchCall).toHaveBeenCalledWith('match_call.joined', {})
  })

  it.each([
    ['sin sesión', () => vi.mocked(extractAuthUser).mockResolvedValue(null as never)],
    [
      'con cuenta del complejo',
      () => vi.mocked(extractAuthUser).mockResolvedValue({ type: 'staff' } as never),
    ],
    ['muy seguido', () => vi.mocked(enforce).mockResolvedValue({ ok: false } as never)],
  ])('%s no anota ni baja', async (_name, arrange) => {
    arrange()
    expect((await joinMatchCallAction(TENANT.slug, ID)).success).toBe(false)
    expect((await leaveMatchCallAction(TENANT.slug, ID)).success).toBe(false)
    expect(service.joinMatchCall).not.toHaveBeenCalled()
    expect(service.leaveMatchCall).not.toHaveBeenCalled()
  })

  it('con el interruptor apagado no se anota, pero se puede bajar', async () => {
    vi.mocked(isMatchCallsEnabled).mockResolvedValue(false)
    expect((await joinMatchCallAction(TENANT.slug, ID)).success).toBe(false)
    expect((await leaveMatchCallAction(TENANT.slug, ID)).success).toBe(true)
  })
})

describe('quien lo pidió, con su link', () => {
  it('cierra y saca su número aunque el interruptor esté apagado', async () => {
    vi.mocked(isMatchCallsEnabled).mockResolvedValue(false)
    expect(await closeOwnMatchCallAction(TENANT.slug, ID, 't')).toEqual({ success: true })
    expect(await removeOwnNumberAction(TENANT.slug, ID, 't')).toEqual({ success: true })
    expect(service.closeMatchCallAsRequester).toHaveBeenCalledWith(TENANT.id, ID)
    expect(service.removeRequesterNumber).toHaveBeenCalledWith(TENANT.id, ID)
  })

  it('con un token que no es de ese aviso no hace nada', async () => {
    vi.mocked(verifyMatchCallToken).mockReturnValue(false)
    expect((await closeOwnMatchCallAction(TENANT.slug, ID, 't')).success).toBe(false)
    expect((await removeOwnNumberAction(TENANT.slug, ID, 't')).success).toBe(false)
    expect(service.closeMatchCallAsRequester).not.toHaveBeenCalled()
    expect(service.removeRequesterNumber).not.toHaveBeenCalled()
  })
})
