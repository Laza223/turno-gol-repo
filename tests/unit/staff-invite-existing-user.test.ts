import { beforeEach, describe, expect, it, vi } from 'vitest'
import type * as StaffServiceModule from '@/modules/staff/staff.service'

const h = vi.hoisted(() => {
  const txLimit = vi.fn(async () => [] as unknown[])
  // assertActorIsAdmin (roles 026) consulta select().from().where().limit()
  // sin innerJoin; por default el actor es admin para que el invite avance.
  const actorLimit = vi.fn(async () => [{ role: 'admin' }] as unknown[])
  // tenant_staff_members insert corre bajo withTenantContext (pool de tenant).
  const tsmInsert = vi.fn()
  const tx = {
    select: () => ({
      from: () => ({
        innerJoin: () => ({ where: () => ({ limit: txLimit }) }),
        where: () => ({ limit: actorLimit }),
      }),
    }),
    insert: tsmInsert,
  }
  // staff_users upsert corre vía getWorkerDb() (pool worker, bypass RLS) —
  // ver upsertStaffUser en staff.service.ts.
  const staffUserInsert = vi.fn()
  const workerDb = { insert: staffUserInsert }
  return {
    extractAuthUser: vi.fn(),
    requireVerifiedOwnerEmail: vi.fn(),
    getStaffTenant: vi.fn(),
    adminRateLimited: vi.fn(),
    inviteUserByEmail: vi.fn(),
    updateUserById: vi.fn(),
    listUsers: vi.fn(),
    createUser: vi.fn(),
    deleteUser: vi.fn(),
    findTenantStaffMember: vi.fn(),
    // withTenantContext solo hace rollback si el callback LANZA: registrarlo
    // permite verificar que un rechazo deshace el alta en tenant_staff_members.
    rolledBack: vi.fn(),
    txLimit,
    actorLimit,
    tsmInsert,
    staffUserInsert,
    workerDb,
    tx,
  }
})

vi.mock('next/navigation', () => ({
  redirect: (u: string) => {
    throw new Error(`REDIRECT:${u}`)
  },
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
// El chequeo de mail de vendedor lee la base: acá no es lo que se mide.
vi.mock('@/modules/sellers/seller.service', () => ({ isSellerEmail: vi.fn(async () => false) }))
vi.mock('@/modules/auth/email-verification.service', () => ({
  INVITE_NOT_VERIFIED_MESSAGE: 'Confirmá tu mail para invitar a tu equipo.',
  requireVerifiedOwnerEmail: h.requireVerifiedOwnerEmail,
}))
vi.mock('@/modules/auth/auth.middleware', () => ({ extractAuthUser: h.extractAuthUser }))
vi.mock('@/modules/tenants/tenant.service', () => ({ getStaffTenant: h.getStaffTenant }))
vi.mock('@/shared/rate-limit/server-action', () => ({ adminRateLimited: h.adminRateLimited }))
vi.mock('@/shared/db/client', () => ({
  withTenantContext: async (_t: string, fn: (tx: unknown) => unknown) => {
    try {
      return await fn(h.tx)
    } catch (err) {
      h.rolledBack()
      throw err
    }
  },
  getWorkerDb: () => h.workerDb,
}))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    auth: {
      admin: {
        inviteUserByEmail: h.inviteUserByEmail,
        updateUserById: h.updateUserById,
        listUsers: h.listUsers,
        createUser: h.createUser,
        deleteUser: h.deleteUser,
      },
    },
  }),
}))

vi.mock('@/modules/staff/staff.service', async (importOriginal) => ({
  ...(await importOriginal<typeof StaffServiceModule>()),
  findTenantStaffMember: h.findTenantStaffMember,
  isStaffEmailUnverified: async () => false,
}))

import { inviteStaffAction, resendInviteAction } from '@/app/(admin)/settings/equipo/actions'

function makeForm(email = 'new@x.com'): FormData {
  const f = new FormData()
  f.set('email', email)
  f.set('firstName', 'Nuevo')
  f.set('lastName', 'Staff')
  return f
}

const ALREADY = {
  data: { user: null },
  error: { message: 'A user with this email address has already been registered' },
}

const EMAIL_EXISTS = { data: { user: null }, error: { code: 'email_exists', message: 'exists' } }
const created = (id: string) => ({ data: { user: { id, app_metadata: {} } }, error: null })

/** Ya hay una cuenta de Auth con ese mail: el primer createUser rebota. */
function existingAccount(user: Record<string, unknown>) {
  h.createUser.mockResolvedValueOnce(EMAIL_EXISTS)
  h.listUsers.mockResolvedValue({ data: { users: [user] }, error: null })
}

const CLAIMS = {
  staff_user_id: 'staff-new',
  tenant_id: 'tenant-1',
  role: 'manager',
  force_password_change: true,
  staff_invited: true,
}

beforeEach(() => {
  vi.resetAllMocks()
  h.requireVerifiedOwnerEmail.mockResolvedValue({ ok: true })
  h.extractAuthUser.mockResolvedValue({
    type: 'staff',
    staffUserId: 'inviter-1',
    id: 'u',
    email: 'a@b.com',
  })
  h.getStaffTenant.mockResolvedValue({ id: 'tenant-1', status: 'active', settings: {} })
  h.adminRateLimited.mockResolvedValue(null)
  h.txLimit.mockResolvedValue([])
  h.actorLimit.mockResolvedValue([{ role: 'admin' }])
  h.updateUserById.mockResolvedValue({ data: {}, error: null })
  h.createUser.mockResolvedValue(created('auth-new'))
  h.inviteUserByEmail.mockResolvedValue({ data: { user: { id: 'auth-new' } }, error: null })
  h.deleteUser.mockResolvedValue({ error: null })
  h.staffUserInsert.mockReturnValue({
    values: () => ({
      onConflictDoUpdate: () => ({ returning: async () => [{ id: 'staff-new' }] }),
    }),
  })
  h.tsmInsert.mockReturnValue({
    values: () => ({ onConflictDoUpdate: async () => undefined }),
  })
})

describe('inviteStaffAction — usuario ya registrado (#47)', () => {
  it('sincroniza staff_user_id preservando el tenant_id/role existentes', async () => {
    h.inviteUserByEmail.mockResolvedValue(ALREADY)
    existingAccount({
      id: 'auth-existing',
      email: 'New@X.com',
      app_metadata: { tenant_id: 'other-tenant', role: 'admin' },
    })

    const res = await inviteStaffAction(makeForm('new@x.com'))

    expect(res).toEqual({ success: true, existingAccount: true })
    expect(h.updateUserById).toHaveBeenCalledTimes(1)
    expect(h.updateUserById).toHaveBeenCalledWith('auth-existing', {
      app_metadata: { tenant_id: 'other-tenant', role: 'admin', staff_user_id: 'staff-new' },
    })
  })

  it('usuario nuevo en auth recibe el claim completo y no se pagina listUsers', async () => {
    h.inviteUserByEmail.mockResolvedValue({ data: { user: { id: 'auth-new' } }, error: null })

    const res = await inviteStaffAction(makeForm('fresh@x.com'))

    expect(res).toEqual({ success: true })
    expect(h.listUsers).not.toHaveBeenCalled()
    // El form de makeForm no manda rol → default Encargado (manager).
    // force_password_change: true porque GoTrue crea el usuario invitado sin
    // contraseña (ver invite.html/Wave 1) — sin el flag entraría directo a
    // /dashboard sin forma de volver a loguearse.
    expect(h.updateUserById).toHaveBeenCalledWith('auth-new', {
      app_metadata: {
        staff_user_id: 'staff-new',
        tenant_id: 'tenant-1',
        role: 'manager',
        force_password_change: true,
        staff_invited: true,
      },
    })
  })
})

describe('inviteStaffAction — falla al grabar los claims', () => {
  it('usuario nuevo: si updateUserById falla, devuelve error y deshace el alta', async () => {
    h.inviteUserByEmail.mockResolvedValue({ data: { user: { id: 'auth-new' } }, error: null })
    h.updateUserById.mockResolvedValue({ data: null, error: { message: 'boom' } })

    const res = await inviteStaffAction(makeForm('fresh@x.com'))

    expect(res.success).toBe(false)
    expect(h.rolledBack).toHaveBeenCalledTimes(1)
  })

  it('usuario ya registrado: si updateUserById falla, devuelve error y deshace el alta', async () => {
    h.inviteUserByEmail.mockResolvedValue(ALREADY)
    existingAccount({
      id: 'auth-existing',
      email: 'new@x.com',
      app_metadata: { staff_user_id: 'staff-new' },
    })
    h.updateUserById.mockResolvedValue({ data: null, error: { message: 'boom' } })

    const res = await inviteStaffAction(makeForm('new@x.com'))

    expect(res.success).toBe(false)
    expect(h.rolledBack).toHaveBeenCalledTimes(1)
  })
})

describe('inviteStaffAction — mail del dueño sin verificar', () => {
  it('rechaza la invitación y no manda ningún mail a terceros', async () => {
    h.requireVerifiedOwnerEmail.mockResolvedValue({
      ok: false,
      error: 'Confirmá tu mail para invitar a tu equipo.',
    })

    const res = await inviteStaffAction(makeForm('new@x.com'))

    expect(res).toEqual({ success: false, error: 'Confirmá tu mail para invitar a tu equipo.' })
    expect(h.inviteUserByEmail).not.toHaveBeenCalled()
    expect(h.staffUserInsert).not.toHaveBeenCalled()
  })
})

describe('inviteStaffAction — el email ya es una cuenta de jugador', () => {
  it('rechaza con mensaje claro, no toca la cuenta y deshace el alta en tenant_staff_members', async () => {
    existingAccount({
      id: 'auth-player',
      email: 'new@x.com',
      app_metadata: { is_player: true, player_id: 'player-1' },
    })

    const res = await inviteStaffAction(makeForm('new@x.com'))

    expect(res).toEqual({
      success: false,
      error:
        'Ese email ya tiene una cuenta de jugador en TurnoGol. Invitá a esa persona con otro email.',
    })
    // Grabarle staff_user_id la dejaba afuera como jugador en su próximo
    // ingreso (account_conflict en el callback), sin volverla staff.
    expect(h.updateUserById).not.toHaveBeenCalled()
    expect(h.deleteUser).not.toHaveBeenCalled()
    expect(h.inviteUserByEmail).not.toHaveBeenCalled()
    expect(h.tsmInsert).not.toHaveBeenCalled()
  })

  it('staff de otro complejo con is_player adulterado en user_metadata: se sincroniza igual', async () => {
    h.inviteUserByEmail.mockResolvedValue(ALREADY)
    existingAccount({
      id: 'auth-existing',
      email: 'new@x.com',
      app_metadata: { tenant_id: 'other-tenant', role: 'admin' },
      user_metadata: { is_player: true },
    })

    const res = await inviteStaffAction(makeForm('new@x.com'))

    expect(res.success).toBe(true)
    expect(h.updateUserById).toHaveBeenCalledWith('auth-existing', {
      app_metadata: { tenant_id: 'other-tenant', role: 'admin', staff_user_id: 'staff-new' },
    })
  })
})

// Cualquiera puede abrir una cuenta con un mail ajeno y una contraseña propia. Invitar no puede
// darle a esa cuenta acceso al complejo.
describe('inviteStaffAction — cuenta que ya existe sin ningún rol', () => {
  const stranger = {
    id: 'auth-stranger',
    email: 'new@x.com',
    app_metadata: { provider: 'email' },
    user_metadata: {},
  }

  it.each([
    ['sin confirmar', stranger],
    ['confirmada', { ...stranger, email_confirmed_at: '2026-01-01T00:00:00Z' }],
    ['sin confirmar y marcada como jugador', { ...stranger, user_metadata: { is_player: true } }],
  ])('%s: se borra antes de invitar y los claims van a una cuenta nueva', async (_n, account) => {
    existingAccount(account)

    const res = await inviteStaffAction(makeForm())

    expect(res).toEqual({ success: true })
    expect(h.deleteUser).toHaveBeenCalledExactlyOnceWith('auth-stranger')
    expect(h.deleteUser.mock.invocationCallOrder[0]!).toBeLessThan(
      h.inviteUserByEmail.mock.invocationCallOrder[0]!,
    )
    expect(h.createUser).toHaveBeenLastCalledWith({
      email: 'new@x.com',
      email_confirm: false,
      app_metadata: CLAIMS,
    })
    expect(h.updateUserById).toHaveBeenCalledExactlyOnceWith('auth-new', { app_metadata: CLAIMS })
  })

  it.each([
    ['dueño de otro complejo', { tenant_id: 't2', role: 'admin', staff_user_id: 's2' }],
    ['dueño sin complejo todavía', { staff_user_id: 's2' }],
    ['super admin', { is_system_admin: true }],
  ])('%s: la cuenta no se borra', async (_n, app_metadata) => {
    h.inviteUserByEmail.mockResolvedValue(ALREADY)
    existingAccount({ id: 'auth-existing', email: 'new@x.com', app_metadata })

    const res = await inviteStaffAction(makeForm())

    expect(res).toEqual({ success: true, existingAccount: true })
    expect(h.deleteUser).not.toHaveBeenCalled()
  })

  it.each([
    ['no aparece en la búsqueda', { data: { users: [] }, error: null }],
    ['la búsqueda falla', { data: null, error: { code: 'unexpected_failure' } }],
  ])('si la cuenta %s, no se invita ni se graba la membresía', async (_n, list) => {
    h.createUser.mockResolvedValue(EMAIL_EXISTS)
    h.listUsers.mockResolvedValue(list)

    const res = await inviteStaffAction(makeForm())

    expect(res.success).toBe(false)
    expect(h.inviteUserByEmail).not.toHaveBeenCalled()
    expect(h.tsmInsert).not.toHaveBeenCalled()
  })

  it('si no se puede borrar, no se invita ni se graba la membresía', async () => {
    existingAccount(stranger)
    h.deleteUser.mockResolvedValue({ error: { code: 'unexpected_failure' } })

    const res = await inviteStaffAction(makeForm())

    expect(res.success).toBe(false)
    expect(h.inviteUserByEmail).not.toHaveBeenCalled()
    expect(h.tsmInsert).not.toHaveBeenCalled()
  })

  it('jugador confirmado que todavía no tiene claims: se rechaza y no se borra', async () => {
    existingAccount({ ...stranger, email_confirmed_at: 'x', user_metadata: { is_player: true } })

    const res = await inviteStaffAction(makeForm())

    expect(res.success).toBe(false)
    expect(h.deleteUser).not.toHaveBeenCalled()
    expect(h.tsmInsert).not.toHaveBeenCalled()
  })

  it('si la invitación a alguien con cuenta propia no sale, su cuenta no se borra', async () => {
    existingAccount({ id: 'auth-existing', email: 'new@x.com', app_metadata: { tenant_id: 't2' } })
    h.inviteUserByEmail.mockResolvedValue({ data: { user: null }, error: { message: 'smtp' } })

    const res = await inviteStaffAction(makeForm())

    expect(res.success).toBe(false)
    expect(h.deleteUser).not.toHaveBeenCalled()
  })

  it('si la invitación no sale, borra la cuenta que acababa de crear', async () => {
    h.inviteUserByEmail.mockResolvedValue({ data: { user: null }, error: { message: 'smtp' } })

    const res = await inviteStaffAction(makeForm())

    expect(res.success).toBe(false)
    expect(h.deleteUser).toHaveBeenCalledExactlyOnceWith('auth-new')
  })
})

describe('resendInviteAction — cuenta sin ningún rol', () => {
  it('si el reenvío no sale, deja la cuenta nueva: borrarla liberaría el mail', async () => {
    h.findTenantStaffMember.mockResolvedValue({ staffUserId: 'staff-new', role: 'manager' })
    h.inviteUserByEmail.mockResolvedValue({ data: { user: null }, error: { message: 'smtp' } })

    const res = await resendInviteAction('new@x.com')

    expect(res.success).toBe(false)
    expect(h.deleteUser).not.toHaveBeenCalled()
  })

  it('la reemplaza antes de reenviar, con los claims del miembro', async () => {
    h.findTenantStaffMember.mockResolvedValue({ staffUserId: 'staff-new', role: 'manager' })
    existingAccount({ id: 'auth-stranger', email: 'new@x.com', app_metadata: {} })
    h.inviteUserByEmail.mockResolvedValue({ data: { user: { id: 'auth-new' } }, error: null })

    const res = await resendInviteAction('new@x.com')

    expect(res).toEqual({ success: true })
    expect(h.deleteUser).toHaveBeenCalledExactlyOnceWith('auth-stranger')
    expect(h.createUser).toHaveBeenLastCalledWith({
      email: 'new@x.com',
      email_confirm: false,
      app_metadata: CLAIMS,
    })
  })
})
