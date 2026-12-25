import type { SubscriptionStatus } from './billing.types'

/**
 * Fin de la prueba que le queda a quien se dio de baja sin haber pagado nunca, o
 * `null` si no le queda. Es la única regla de "vuelve y el primer cobro sale al
 * terminar la prueba" (decisión del 2026-12-25): la usan `reactivate()` y
 * `/reactivar`, así lo que se promete es lo que se cobra.
 */
export function trialLeftAfterCancel(
  sub: { status: SubscriptionStatus; lastPaymentAt: Date | string | null },
  trialEndsAt: Date | string | null | undefined,
  now: Date,
): Date | null {
  if (sub.status !== 'canceled' || sub.lastPaymentAt || !trialEndsAt) return null
  const end = new Date(trialEndsAt)
  return end > now ? end : null
}
