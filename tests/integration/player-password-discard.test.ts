import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { parse as parseEnv } from 'dotenv'
import { afterAll, describe, expect, it } from 'vitest'
import { createClient, type Session, type User } from '@supabase/supabase-js'
import { createHmac } from 'node:crypto'
import { NextRequest } from 'next/server'
import { POST as openAppSession } from '@/app/api/mobile/v1/session/route'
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

/** Código de un solo uso del segundo factor (RFC 6238) a partir del secreto en base32. */
function totp(secret: string): string {
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  const bits = [...secret].map((c) => abc.indexOf(c).toString(2).padStart(5, '0')).join('')
  const key = Buffer.from((bits.match(/.{8}/g) ?? []).map((b) => parseInt(b, 2)))
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)))
  const hash = createHmac('sha1', key).update(counter).digest()
  const value = hash.readUInt32BE(hash[19]! & 15) & 0x7fffffff
  return String(value % 1_000_000).padStart(6, '0')
}

/** Cuenta que nace con contraseña y queda confirmada cuando entran con el código del mail. */
async function accountWithPassword(
  data: Record<string, unknown> = { is_player: true },
): Promise<{ email: string; session: Session; user: User }> {
  const email = `sin-clave-${Date.now()}-${emails.length}@turnogol.test`
  emails.push(email)
  const { data: link, error: linkErr } = await admin().auth.admin.generateLink({
    type: 'signup',
    email,
    password: PASSWORD,
    options: { data },
  })
  if (linkErr || !link.properties) throw new Error(`generateLink falló: ${linkErr?.message}`)
  authIds.push(link.user.id)
  const { data: verified, error } = await anon().auth.verifyOtp({
    type: 'signup',
    token_hash: link.properties.hashed_token,
  })
  if (error || !verified.session || !verified.user) {
    throw new Error(`verifyOtp falló: ${error?.message}`)
  }
  return { email, session: verified.session, user: verified.user }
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

  it('sin la marca de jugador, la API de la app la rechaza y la contraseña deja de valer', async () => {
    const owner = await accountWithPassword({})

    const res = await openAppSession(
      new NextRequest('http://localhost/api/mobile/v1/session', {
        method: 'POST',
        headers: { authorization: `Bearer ${owner.session.access_token}` },
      }),
    )

    expect(res.status).toBe(409)
    expect((await withPassword(owner.email)).error?.code).toBe('invalid_credentials')
    expect(await refreshWorks(owner.session)).toBe(true)
  }, 30_000)

  it('un segundo factor puesto con la contraseña no traba el alta', async () => {
    const owner = await accountWithPassword()
    const other = anon()
    await other.auth.signInWithPassword({ email: owner.email, password: PASSWORD })
    const { data: factor } = await other.auth.mfa.enroll({ factorType: 'totp' })
    const verified = await other.auth.mfa.challengeAndVerify({
      factorId: factor!.id,
      code: totp(factor!.totp.secret),
    })
    expect(verified.error).toBeNull()
    // Quien vuelve a entrar recibe la cuenta con el factor puesto.
    const { data: link } = await admin().auth.admin.generateLink({
      type: 'magiclink',
      email: owner.email,
    })
    const { data: again } = await anon().auth.verifyOtp({
      type: 'email',
      token_hash: link.properties!.hashed_token,
    })

    const result = await provisionPlayer(again.user!, {
      ...OPTS,
      accessToken: again.session!.access_token,
    })

    expect(result).toMatchObject({ ok: true })
    expect((await withPassword(owner.email)).error?.code).toBe('invalid_credentials')
    const { data: after } = await admin().auth.admin.getUserById(again.user!.id)
    expect(after.user?.factors ?? []).toHaveLength(0)
    expect(await refreshWorks(again.session!)).toBe(true)
  }, 30_000)
})
