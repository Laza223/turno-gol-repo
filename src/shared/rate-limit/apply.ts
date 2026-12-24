import { captureMessage } from '@/lib/sentry'
import { POLICIES, type PolicyName } from './policies'
import { getLimiter } from './client'
import { isNonProductionRuntime } from '@/shared/runtime-env'

export type RateLimitOutcome = {
  ok: boolean
  limit: number
  remaining: number
  reset: number
  unavailable: boolean
}

// Upstash-down alerting. A sustained outage makes EVERY request hit the catch
// block, so we dedupe to at most one Sentry event per policy per cooldown to
// avoid flooding. State is per-isolate (fine for serverless/edge); a real
// outage still surfaces on every instance.
const ALERT_COOLDOWN_MS = 60_000
const lastAlertAt = new Map<PolicyName, number>()

function reportLimiterUnavailable(name: PolicyName, err: unknown): void {
  // Alerting must NEVER break the limiter — swallow anything Sentry throws.
  try {
    const now = Date.now()
    const last = lastAlertAt.get(name) ?? 0
    if (now - last < ALERT_COOLDOWN_MS) return
    lastAlertAt.set(name, now)
    captureMessage(`Rate limiter unavailable (Upstash) for policy "${name}"`, {
      level: 'warning',
      extra: {
        policy: name,
        failMode: POLICIES[name].failMode,
        error: err instanceof Error ? err.message : String(err),
      },
    })
  } catch {
    /* noop */
  }
}

/** Test-only: clears the alert-dedup state between cases. */
export function __resetLimiterAlertsForTests(): void {
  lastAlertAt.clear()
}

export async function enforce(name: PolicyName, key: string): Promise<RateLimitOutcome> {
  // E2E test runs don't have Upstash credentials. Policies with
  // failMode='closed' (authMagicLink, authVerify, authPassword, authRegister,
  // pinAttempts) would otherwise block every request and make those flows
  // untestable. NEXT_PUBLIC_E2E=1 is
  // set ONLY by the playwright webServer config and never in real envs.
  //
  // Hardening (auditoría integral 2026-09-06): "nunca se setea en un entorno
  // real" era una convención, no un candado — y `NEXT_PUBLIC_` viaja al bundle,
  // así que basta con que quede escrita una vez en el proyecto de Vercel para
  // apagar el rate limiting de producción entera, en silencio. Ahora está
  // duro-gateada por el runtime, igual que `MP_MOCK_ENABLED`, que apaga una
  // defensa del mismo calibre y ya lo hacía así.
  const isDevWithoutUpstash =
    process.env.NODE_ENV === 'development' &&
    (!process.env.UPSTASH_REDIS_REST_URL || !process.env.UPSTASH_REDIS_REST_TOKEN)

  const e2eBypass = process.env.NEXT_PUBLIC_E2E === '1' && isNonProductionRuntime()

  if (e2eBypass || isDevWithoutUpstash) {
    const p = POLICIES[name]
    return { ok: true, limit: p.limit, remaining: p.limit, reset: 0, unavailable: true }
  }
  try {
    const l = getLimiter(name)
    const r = await l.limit(key)
    return {
      ok: r.success,
      limit: r.limit,
      remaining: r.remaining,
      reset: r.reset,
      unavailable: false,
    }
  } catch (err) {
    const p = POLICIES[name]
    reportLimiterUnavailable(name, err)
    return {
      ok: p.failMode === 'open',
      limit: p.limit,
      remaining: 0,
      reset: Date.now() + 60_000,
      unavailable: true,
    }
  }
}

/**
 * 429 response in the standard docs/tecnico/integraciones.md envelope. Built inline (not via
 * `@/shared/api-error`) to stay edge-safe: this is called from the edge
 * middleware, which cannot import `node:async_hooks`. The caller may pass the
 * trace `requestId`; the edge middleware also echoes it via the `x-request-id`
 * response header.
 */
export function rateLimit429(outcome: RateLimitOutcome, requestId?: string): Response {
  const retryAfter = Math.max(1, Math.ceil((outcome.reset - Date.now()) / 1000))
  const body = {
    error: {
      code: 'RATE_LIMITED',
      message: 'Hiciste muchos intentos seguidos. Probá de nuevo en unos segundos.',
    },
    meta: { request_id: requestId ?? null },
  }
  return new Response(JSON.stringify(body), {
    status: 429,
    headers: {
      'Content-Type': 'application/json',
      'Retry-After': String(retryAfter),
      'X-RateLimit-Limit': String(outcome.limit),
      'X-RateLimit-Remaining': String(outcome.remaining),
    },
  })
}
