import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { parse as parseEnv } from 'dotenv'
import { afterAll, describe, expect, it } from 'vitest'
import { createClient, type Session, type User } from '@supabase/supabase-js'
import { provisionPlayer } from '@/modules/auth/player-provision.service'
import { getSql } from '@/shared/db/client'

// Un jugador entra sin contraseña. Contra el GoTrue real: la contraseña que traiga la cuenta deja de
// valer en el alta, sin cerrar la sesión de quien está entrando.
//
// Necesita la API de auth (`pnpm supabase:start`): el job de integración del CI levanta solo Postgres
// y acá se saltea, igual que `session-cookie-chunking.test.ts`.

const envLocal = path.resolve(process.cwd(), '.env.local')
if (existsSync(envLocal)) {
  const parsed = parseEnv(readFileSync(envLocal))
  for (const key of [
    'NEXT_PUBLIC_SUPABASE_URL',
    'NEXT_PUBLIC_SUPABASE_ANON_KEY',
    'SUPABASE_SERVICE_ROLE_KEY',
  ]) {
    if (process.env[key] === undefined && parsed[key] !== undefined) process.env[key] = parsed[key]
  }
}

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY
const HAY_AUTH = Boolean(URL_ && ANON && SERVICE)
if (!HAY_AUTH) {
  console.warn('[player-password-discard] SALTEADO: falta la API de auth de Supabase.')
}

const NO_PERSIST = { auth: { persistSession: false, autoRefreshToken: false } }
const PASSWORD = 'Prueba-local-1234!'
const OPTS = { agreedTerms: true, termsVersion: 'v1' }

const emails: string[] = []
const authIds: string[] = []

const admin = () => createClient(URL_!, SERVICE!, NO_PERSIST)
const anon = () => createClient(URL_!, ANON!, NO_PERSIST)

/** Cuenta que nace con contraseña y queda confirmada cuando entran con el código del mail. */
async function accountWithPassword(): Promise<{ email: string; session: Session; user: User }> {
  const email = `sin-clave-${Date.now()}-${emails.length}@turnogol.test`
  emails.push(email)
  const { data: link, error: linkErr } = await admin().auth.admin.generateLink({
    type: 'signup',
    email,
    password: PASSWORD,
    options: { data: { is_player: true } },
  })
  if (linkErr || !link.properties) throw new Error(`generateLink falló: ${linkErr?.message}`)
  authIds.push(link.user.id)
  const { data, error } = await anon().auth.verifyOtp({
    type: 'signup',
    token_hash: link.properties.hashed_token,
  })
  if (error || !data.session || !data.user) throw new Error(`verifyOtp falló: ${error?.message}`)
  return { email, session: data.session, user: data.user }
}

const withPassword = (email: string) =>
  anon().auth.signInWithPassword({ email, password: PASSWORD })

const refreshWorks = async (session: Session) => {
  const { data } = await anon().auth.refreshSession({ refresh_token: session.refresh_token })
  return Boolean(data.session)
}

afterAll(async () => {
  if (!HAY_AUTH) return
  for (const id of authIds) await admin().auth.admin.deleteUser(id)
  for (const email of emails) await getSql()`DELETE FROM players WHERE email = ${email}`
})

describe.skipIf(!HAY_AUTH)('alta de jugador: la cuenta queda sin contraseña', () => {
  it('la contraseña y las otras sesiones dejan de valer; la de quien entra sigue', async () => {
    const owner = await accountWithPassword()
    const other = await withPassword(owner.email)
    expect(other.data.session).toBeTruthy()

    const result = await provisionPlayer(owner.user, {
      ...OPTS,
      accessToken: owner.session.access_token,
    })

    expect(result).toMatchObject({ ok: true, claimsUpdated: true })
    expect((await withPassword(owner.email)).error?.code).toBe('invalid_credentials')
    expect(await refreshWorks(other.data.session!)).toBe(false)
    const { data } = await anon().auth.refreshSession({
      refresh_token: owner.session.refresh_token,
    })
    expect(data.user?.app_metadata.is_player).toBe(true)
  }, 30_000)

  it('una sesión abierta con contraseña no da de alta al jugador, ni refrescada', async () => {
    const owner = await accountWithPassword()
    const other = await withPassword(owner.email)
    const { data } = await anon().auth.refreshSession({
      refresh_token: other.data.session!.refresh_token,
    })

    const result = await provisionPlayer(data.user!, {
      ...OPTS,
      accessToken: data.session!.access_token,
    })

    expect(result).toEqual({ ok: false, reason: 'provision_failed' })
    const rows = await getSql()`SELECT id FROM players WHERE email = ${owner.email}`
    expect(rows).toHaveLength(0)
  }, 30_000)
})
