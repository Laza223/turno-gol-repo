import { isExpiredStatus } from '@/modules/tenants/tenant.lifecycle'
import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { asc, eq } from 'drizzle-orm'
import { extractAuthUser } from '@/modules/auth/auth.middleware'
import { getStaffTenant } from '@/modules/tenants/tenant.service'
import { getStaffRole } from '@/modules/staff/staff.service'
import { getDb, withTenantContext } from '@/shared/db/client'
import { plans } from '@/shared/db/schema'
import { getBillingPayerEmail, getSubscriptionState } from '@/modules/billing/billing.service'
import { listCourts } from '@/modules/courts/court.service'
import { COURT_COUNT_QUOTE_PREFIX, type PricingParams } from '@/modules/billing/pricing'
import {
  changeUnverifiedEmailAction,
  resendVerificationEmailAction,
} from '@/app/(admin)/actions/email-verification'
import { getEmailVerificationState } from '@/modules/auth/email-verification.service'
import { CuotaSection } from '@/app/(admin)/settings/facturacion/CuotaSection'
import { firstCuotaPricing } from '@/app/(admin)/settings/facturacion/cuota-pricing'
import { CancelSubscriptionSection } from '@/app/(admin)/settings/facturacion/CancelSubscriptionSection'
import { CANCELABLE } from '@/modules/billing/cancelable-statuses'
import { trialLeftAfterCancel } from '@/modules/billing/trial-resume'
import { MpPayerEmailSection } from '@/app/(admin)/settings/facturacion/MpPayerEmailSection'
import { updateMpPayerEmailAction } from '@/app/(admin)/settings/facturacion/actions'
import { SUPPORT_EMAIL } from '@/shared/constants'
import '@/components/world/portal-app.css'
import '@/components/booking/reserva.css'
import { buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { SwitchTenantLink } from '@/app/(public)/SwitchTenantLink'
import { resolveStaffTenants } from '@/modules/auth/auth.service'

// ENS-20: destino del "recovery por UI" del ciclo de dunning
// (past_due → suspended → blocked → churned). Vive fuera de (admin) para
// esquivar su gate (que es justo lo que manda acá a suspended/blocked/churned/
// canceled), pero requiere sesión de staff — no es una página pública.
export const dynamic = 'force-dynamic'
export const metadata: Metadata = {
  // Sin el sufijo "— TurnoGol": lo agrega el template `%s · TurnoGol` del layout
  // raíz, y quedaba duplicado (🟡 QA 2026-08-14, mismo caso que /suspended).
  title: 'Reactivar cuenta',
  robots: { index: false, follow: false },
}

/** Estados desde los que billing.service.reactivate() permite pedir un preapproval nuevo. */
const REACTIVATE_ELIGIBLE = new Set([
  // Pagar con otra tarjeta desde el primer rechazo (decisión del 2026-12-19).
  'past_due',
  'canceled',
  'churned',
  'suspended',
  'blocked',
  'trial_expired',
  // Alias viejo de `trial_expired`: se borra con el PR que migra las filas.
  'free',
])

const EXPIRED_COPY = {
  title: 'Tu plan no está activo',
  description:
    'Tus datos y los turnos confirmados siguen. Las reservas online y la carga de turnos nuevos están pausadas. Activá el plan para volver a usar TurnoGol.',
}

const STATUS_COPY: Record<string, { title: string; description: string }> = {
  past_due: {
    title: 'No se pudo cobrar tu último pago',
    description:
      'Tu complejo sigue andando normal. Para pagar con otra tarjeta, tocá el botón y terminá el pago en Mercado Pago. Al tocarlo se da de baja el débito anterior, que ya no se vuelve a intentar.',
  },
  suspended: {
    title: 'Tu cuenta está suspendida',
    description:
      'El panel quedó en modo solo lectura por falta de pago: podés ver tus datos, pero no operar (crear reservas, cobrar, etc). Regularizá el pago para volver a operar.',
  },
  blocked: {
    title: 'Tu cuenta está bloqueada',
    description:
      'No tenés acceso al panel por falta de pago prolongada. Reactivá tu plan para recuperar el acceso.',
  },
  churned: {
    title: 'Tu cuenta fue dada de baja',
    description:
      'Por falta de pago prolongada, tu cuenta fue dada de baja. Todavía podés reactivarla y recuperar tus datos antes de que se eliminen.',
  },
  // `trial_expired` (la prueba terminó o el plan dejó de pagarse). `free` es el
  // alias viejo hasta migrar las filas.
  trial_expired: EXPIRED_COPY,
  free: EXPIRED_COPY,
  canceled: {
    title: 'Cancelaste tu suscripción',
    description: 'Podés reactivarla cuando quieras y seguir operando con tus datos intactos.',
  },
}

/**
 * Prueba vencida sin pago (decisión 2026-10-22): `suspended` sin mora abierta
 * (`dunning_started_at` vacío). El texto de `suspended` de arriba habla de
 * "falta de pago", que acá no aplica: el complejo todavía no pagó nunca.
 */
const TRIAL_READ_ONLY_COPY = {
  title: 'Tu prueba terminó',
  description:
    'El panel quedó en solo lectura: podés ver tus datos, pero no cargar reservas, cobrar ni cambiar nada. Activá tu plan para volver a usar TurnoGol.',
}

const DEFAULT_COPY = {
  title: 'Tu cuenta necesita atención',
  description: 'Contactá a soporte para regularizar tu cuenta.',
}

/** Salidas de la pantalla: la píldora verde (principal) y la de vidrio. */
const PILL_GO = cn(buttonVariants({ variant: 'pill', size: 'pill' }))
const PILL_GLASS = cn(buttonVariants({ variant: 'pill-glass', size: 'pill' }))
/** El panel de vidrio pintado que envuelve a cada sección de facturación del panel. */
const PANEL = 'glass-painted rounded-[28px] p-5'

function formatDate(d: Date | string): string {
  return new Date(d).toLocaleDateString('es-AR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'America/Argentina/Buenos_Aires',
  })
}

/**
 * Parámetros de precio por cancha (migr. 090/091). `plans` es tabla global sin
 * RLS (CLAUDE.md: "Tablas globales: tenants, players, staff_users, plans...")
 * — se lee del pool restringido sin necesitar `app.current_tenant_id`.
 *
 * Ya no se traen "los planes": desde el 2026-09-17 hay una sola fila activa y
 * lo único que aporta son los tres parámetros de la cuenta.
 */
async function loadCuotaPricing(quotePlanId?: string): Promise<PricingParams | null> {
  const db = getDb()
  const rows = await db
    .select({
      slug: plans.slug,
      priceFirstCourtCents: plans.priceFirstCourtCents,
      priceExtraCourtCents: plans.priceExtraCourtCents,
      annualDiscountBps: plans.annualDiscountBps,
    })
    .from(plans)
    .where(quotePlanId ? eq(plans.id, quotePlanId) : eq(plans.isActive, true))
    .orderBy(asc(plans.sortOrder))
  return firstCuotaPricing(rows)
}

export default async function ReactivarPage() {
  const user = await extractAuthUser()
  if (!user || user.type !== 'staff' || !user.staffUserId) redirect('/login')

  const tenant = await getStaffTenant(user.staffUserId, user.tenantId)
  if (!tenant) redirect('/login')

  // Mismo criterio que /suspended: la salida solo se ofrece si hay a dónde ir.
  const variosComplejos = (await resolveStaffTenants(user.staffUserId)).length > 1

  // Ya regularizado (o todavía en trial): no hay nada que reactivar acá.
  if (tenant.status === 'active' || tenant.status === 'trialing') redirect('/dashboard')

  // Rol SIEMPRE leído de la DB (nunca el claim del JWT — CLAUDE.md).
  const role = await getStaffRole(tenant.id, user.staffUserId)

  if (role !== 'admin') {
    return (
      <div className="portal-ambient">
        <section className="pa-col text-center">
          <h1 className="rv-h1">
            {isExpiredStatus(tenant.status) ? 'Tu plan no está activo' : 'Cuenta pausada'}
          </h1>
          <p className="rv-sub">
            {isExpiredStatus(tenant.status)
              ? 'Avisale al dueño del complejo para que lo active. Mientras tanto podés ver el panel y operar los turnos que ya estaban confirmados.'
              : 'Pedile al dueño del complejo que regularice el pago para volver a operar.'}
          </p>
          {variosComplejos && (
            <div className="mt-6 grid justify-items-center">
              <SwitchTenantLink className={PILL_GLASS} />
            </div>
          )}
        </section>
      </div>
    )
  }

  let sub: Awaited<ReturnType<typeof getSubscriptionState>> | null = null
  try {
    sub = await withTenantContext(tenant.id, (tx) => getSubscriptionState(tenant.id, tx))
  } catch {
    sub = null
  }

  const courts = await withTenantContext(tenant.id, (tx) => listCourts(tenant.id, tx))
  // Piso de la cuota: las canchas PRENDIDAS. Reactivar por menos sería volver
  // a operar de más pagando de menos (el server lo corta igual).
  const onlineCourts = courts.filter((c) => c.status === 'online').length

  const trialReadOnly = tenant.status === 'suspended' && !!sub && !sub.dunningStartedAt
  const trialLeft = sub ? trialLeftAfterCancel(sub, tenant.trialEndsAt, new Date()) : null
  const baseCopy = trialReadOnly
    ? TRIAL_READ_ONLY_COPY
    : (STATUS_COPY[tenant.status] ?? DEFAULT_COPY)
  const copy = trialLeft
    ? {
        ...baseCopy,
        description: `Todavía te quedan días de prueba. Si reactivás, el primer cobro sale recién el ${formatDate(trialLeft)}.`,
      }
    : baseCopy
  const deadline = sub?.scheduledDeletionAt ?? null
  // Server Component: el cuerpo corre UNA vez por request, en el servidor. La
  // regla del React Compiler apunta a renders de CLIENTE, que se pueden
  // re-ejecutar en cualquier momento — ahí sí una lectura del reloj da
  // resultados distintos entre renders del mismo componente. Acá no.
  // eslint-disable-next-line react-hooks/purity
  const deadlinePassed = deadline ? new Date(deadline).getTime() <= Date.now() : false
  const canReactivate = REACTIVATE_ELIGIBLE.has(tenant.status) && !deadlinePassed

  const emailState = canReactivate ? await getEmailVerificationState(user.staffUserId) : null
  const verifyEmail =
    emailState && !emailState.verified
      ? {
          email: emailState.email,
          resendAction: resendVerificationEmailAction,
          changeEmailAction: changeUnverifiedEmailAction,
        }
      : undefined

  const pricing = canReactivate
    ? await loadCuotaPricing(
        sub?.planSlug.startsWith(COURT_COUNT_QUOTE_PREFIX) ? sub.planId : undefined,
      )
    : null
  // Plus EFECTIVO que se factura, igual que /settings/facturacion: `reactivate()`
  // vuelve a cobrar con el Plus de la suscripción, así que la pantalla tiene que
  // mostrar ese mismo monto.
  const plusBilledCents = sub && pricing && sub.plus.enabled ? sub.plus.monthlyCents : 0

  // Con qué cuenta de MercadoPago paga (migr. 078). Va acá y no solo en
  // /settings/facturacion porque al dueño suspendido o bloqueado esta es la
  // única página de facturación que le queda (/settings/facturacion lo manda
  // acá; bloqueado, el panel entero lo saca): si el cobro
  // rebota por el email, corregirlo tiene que ser posible SIN salir de acá.
  const payer = await withTenantContext(tenant.id, (tx) => getBillingPayerEmail(tenant.id, tx))

  return (
    <div className="portal-ambient">
      <section className="pa-col grid gap-6">
        <div className="text-center">
          <h1 className="rv-h1">{copy.title}</h1>
          <p className="rv-sub">{copy.description}</p>

          {deadline && (
            <p className="mt-2 text-sm font-semibold text-portal-bad">
              {deadlinePassed
                ? `El plazo para reactivar venció el ${formatDate(deadline)}.`
                : `Tenés hasta el ${formatDate(deadline)} para reactivar antes de que se eliminen tus datos.`}
            </p>
          )}
        </div>

        {canReactivate && pricing && (
          <div className={PANEL}>
            <CuotaSection
              pricing={pricing}
              mode="reactivate"
              onlineCourts={onlineCourts}
              billedCourts={sub?.billedCourts ?? 1}
              billingCycle={sub?.billingCycle ?? 'monthly'}
              plusMonthlyCents={plusBilledCents}
              verifyEmail={verifyEmail}
              reactivateVerb={tenant.status === 'past_due' ? 'Pagar' : 'Reactivar'}
            />
          </div>
        )}

        {canReactivate && pricing && (
          <div className={PANEL}>
            <MpPayerEmailSection
              currentEmail={payer.override}
              ownerEmail={payer.ownerEmail}
              action={updateMpPayerEmailAction}
            />
          </div>
        )}

        {(!canReactivate || !pricing) && (
          <div className="flex flex-col items-center gap-3 text-center">
            <a href={`mailto:${SUPPORT_EMAIL}`} className={PILL_GO}>
              Contactar a soporte
            </a>
          </div>
        )}

        {tenant.status === 'past_due' && (
          <div className="flex justify-center">
            <Link href="/dashboard" className={PILL_GLASS}>
              Volver al panel
            </Link>
          </div>
        )}

        {/*
        Fix 2 (R2-4 residual): el backend ya acepta `cancel()` para
        `suspended` (`withBillingTenant`, ver `/api/billing/cancel`), pero
        `/settings/facturacion` manda a todo `suspended` acá — sin esto, un
        dueño en mora no tenía NINGÚN camino de UI a la baja (Res. 424/2020:
        la baja debe ser tan fácil como el alta). Reutiliza
        `CancelSubscriptionSection`, gateado por el mismo `CANCELABLE` que
        `/settings/facturacion` (nunca para `canceled`/`blocked`/`churned`,
        que no son transiciones válidas de `cancel()`).

        La prueba vencida (`trialReadOnly`) tampoco la ve, igual que
        `trialing`: nunca eligió plan, no hay nada que dar de baja. Antes del
        2026-10-22 la prueba vencida iba directo a `blocked`, que tampoco la
        mostraba.
      */}
        {isExpiredStatus(tenant.status) && (
          <div className="flex flex-col items-center">
            <Link href="/dashboard" className={PILL_GLASS}>
              Volver al panel
            </Link>
          </div>
        )}

        {sub && CANCELABLE.has(sub.status) && !trialReadOnly && (
          <div className={PANEL}>
            <CancelSubscriptionSection
              status={sub.status}
              accessUntil={new Date(sub.currentPeriodEnd).toISOString()}
              context="reactivar"
            />
          </div>
        )}

        {variosComplejos && (
          <div className="flex flex-col items-center">
            <SwitchTenantLink className={PILL_GLASS} />
          </div>
        )}
      </section>
    </div>
  )
}
