import { WhatsappIcon } from '@/components/icons/WhatsappIcon'
import {
  CalendarBlankIcon,
  ClockIcon,
  CreditCardIcon,
  DownloadSimpleIcon,
  EnvelopeIcon,
  EyeIcon,
  GiftIcon,
  GlobeIcon,
  HandCoinsIcon,
  MoneyIcon,
  ReceiptIcon,
  SignOutIcon,
  StorefrontIcon,
  UsersIcon,
  WalletIcon,
} from '@phosphor-icons/react/ssr'
import { requireAdminStaff } from '@/modules/staff/guards'
import { withTenantContext } from '@/shared/db/client'
import { getSubscriptionState, listActivePlans } from '@/modules/billing/billing.service'
import { REFERRAL_REWARD_CAP } from '@/shared/constants'
import { buildPriceBreakdown, canQuoteCourtCount } from '@/modules/billing/pricing'
import { listStaffRoster } from '@/modules/staff/staff.service'
import { getProfileGaps } from '@/modules/tenants/setup-gaps'
import {
  getWhatsappPlusState,
  type WhatsappConnectionView,
} from '@/modules/whatsapp-bot/whatsapp-bot.connection'
import { bookingMinAdvanceHours } from '@/modules/tenants/tenant.utils'
import { deriveScheduleView, type LooseOpeningHours } from '@/lib/schedule/schedule-view'
import { formatArs } from '@/lib/format'
import type { StatusTone } from '@/lib/status-tone'
import { firstCuotaPricing } from './facturacion/cuota-pricing'
import { SUBSCRIPTION_STATUS_LABEL } from './facturacion/subscription-status-label'
import { SettingsHeader } from './SettingsHeader'
import { SettingsIndex, type SettingsIndexGroup } from './SettingsIndex'

/**
 * Portada de Ajustes (2026-09-25). Antes era un `redirect('/settings/reservas')`
 * y se entraba por la segunda de cinco pestañas; ahora el riel trae acá.
 *
 * Cada renglón lleva el valor de hoy para que el dueño vea cómo está sin
 * entrar. Los que salen de la suscripción o del equipo son lecturas que ya
 * hacen Suscripción y Equipo; si alguna falla, el renglón queda sin valor en
 * vez de romper la portada.
 */
export default async function SettingsPage() {
  const { user, tenant } = await requireAdminStaff({ allowReadOnly: true })
  const s = tenant.settings

  const [{ sub, pricing }, staffRoster, whatsapp] = await Promise.all([
    withTenantContext(tenant.id, async (tx) => {
      const subscription = await getSubscriptionState(tenant.id, tx)
      const plans = subscription ? await listActivePlans(tx, subscription.planId) : null
      return { sub: subscription, pricing: plans ? firstCuotaPricing(plans) : null }
    }).catch(() => ({ sub: null, pricing: null })),
    listStaffRoster(tenant.id),
    // Extra pago: el renglón solo aparece en los complejos que lo tienen.
    getWhatsappPlusState(tenant.id),
  ])
  const activeStaff = staffRoster.filter((m) => m.isActive).length

  const mpConnected = !!tenant.mpConnectedAt
  const mpDisconnected = mpConnected && !!tenant.mpDisconnectedAt
  const deposit = mpConnected && s.requires_deposit !== false
  const hours = deriveScheduleView(tenant.openingHours as LooseOpeningHours).general
  const gaps = getProfileGaps(tenant).length
  const pendingSetup = s.pending_setup ?? []

  const groups: SettingsIndexGroup[] = [
    {
      title: 'Lo que ve el jugador',
      lead: 'En tu página y cuando reserva.',
      icon: EyeIcon,
      items: [
        {
          label: 'Reservas por internet',
          effect: 'Si puede reservar solo y con cuánta anticipación.',
          value:
            s.allow_online_booking !== false
              ? `Sí · ${s.booking_advance_days ?? 6} días${
                  bookingMinAdvanceHours(s) > 0
                    ? ` · mín. ${bookingMinAdvanceHours(s)} h antes`
                    : ''
                }`
              : 'No',
          icon: GlobeIcon,
          tone: s.allow_online_booking !== false ? 'success' : 'neutral',
          href: '/settings/reservas',
        },
        {
          label: 'Horarios',
          effect: 'A qué hora abrís cada día y los días que cerrás.',
          value: pendingSetup.includes('hours')
            ? 'Sin cargar'
            : pendingSetup.length > 0
              ? 'Falta el precio'
              : `${hours.open} a ${hours.close}`,
          alert: pendingSetup.length > 0,
          icon: ClockIcon,
          ...(pendingSetup.length > 0 && { tone: 'warning' as const }),
          href: '/settings/horarios',
        },
        {
          label: 'Página pública',
          effect: 'Fotos, contacto y dónde queda.',
          value:
            gaps > 0 ? (gaps === 1 ? 'Le falta 1 cosa' : `Le faltan ${gaps} cosas`) : undefined,
          alert: gaps > 0,
          icon: StorefrontIcon,
          tone: 'warning',
          href: '/settings/perfil',
        },
        ...(whatsapp ? [whatsappItem(whatsapp.connection)] : []),
      ],
    },
    {
      title: 'Cobrarle al jugador',
      lead: 'La seña de las reservas por internet.',
      icon: MoneyIcon,
      items: [
        {
          label: 'Seña',
          effect: deposit
            ? 'Cuánto paga al reservar y cuándo se le devuelve.'
            : (s.late_cancel_hours ?? 0) > 0
              ? `Cancelar con menos de ${s.late_cancel_hours} h tiene consecuencias.`
              : 'Cancelar a último momento no tiene consecuencias.',
          value: deposit ? `${s.deposit_percentage ?? 30} %` : 'Sin seña',
          icon: HandCoinsIcon,
          tone: deposit ? 'success' : 'neutral',
          href: '/settings/reservas#sena',
        },
        {
          label: 'Mercado Pago para cobrar la seña',
          effect: 'Donde te entra esa plata.',
          value: mpDisconnected ? 'Desconectado' : mpConnected ? 'Conectado' : 'Sin conectar',
          icon: WalletIcon,
          tone: mpConnected && !mpDisconnected ? 'success' : 'warning',
          href: '/settings/reservas#mercado-pago',
        },
      ],
    },
    {
      title: 'Lo que pagás a TurnoGol',
      lead: 'Tu cuota por cancha.',
      icon: ReceiptIcon,
      items: [
        {
          label: 'Cuota y pagos',
          effect: pricing?.byCourtCount
            ? 'Importe según las canchas de tu cuota.'
            : pricing
              ? pricing.priceFirstCourtCents === pricing.priceExtraCourtCents
                ? `${formatArs(pricing.priceFirstCourtCents)} por cancha al mes.`
                : `${formatArs(pricing.priceFirstCourtCents)} la primera cancha y ${formatArs(pricing.priceExtraCourtCents)} cada una de las demás.`
              : 'Cuánto pagás y tus pagos.',
          value: cuotaValue(sub, pricing),
          icon: ReceiptIcon,
          tone: cuotaTone(sub),
          href: '/settings/facturacion',
        },
        {
          label: 'Cuenta de Mercado Pago con la que pagás',
          effect: 'A qué cuenta te cobramos.',
          icon: CreditCardIcon,
          href: '/settings/facturacion#cuenta-mp',
        },
        {
          label: 'Dar de baja TurnoGol',
          effect: 'Qué pasa y hasta cuándo seguís.',
          icon: SignOutIcon,
          href: '/settings/facturacion#baja',
        },
      ],
    },
    {
      title: 'Vos y tu equipo',
      lead: 'Quién entra y qué le llega.',
      icon: UsersIcon,
      items: [
        {
          label: 'Equipo',
          effect: 'Sumar un encargado o sacarlo.',
          value: activeStaff === 1 ? '1 persona' : `${activeStaff} personas`,
          icon: UsersIcon,
          href: '/settings/equipo',
        },
        {
          label: 'Email para entrar',
          effect: 'Con el que entrás a TurnoGol.',
          value: user.email,
          icon: EnvelopeIcon,
          plainValue: true,
          href: '/settings/equipo#tu-usuario',
        },
        {
          label: 'Resumen semanal',
          effect: 'Lo que entró en la semana, los lunes a las 8.',
          value: s.weekly_summary_email_opt_in ? 'Por email' : 'Apagado',
          icon: CalendarBlankIcon,
          href: '/settings/equipo#tu-usuario',
        },
        {
          label: 'Invitá otro complejo',
          effect: `Obtené hasta ${REFERRAL_REWARD_CAP} meses gratis de TurnoGol.`,
          icon: GiftIcon,
          href: '/settings/invitar',
        },
      ],
    },
    {
      title: 'Tus datos',
      lead: 'Son tuyos: los bajás cuando quieras.',
      icon: DownloadSimpleIcon,
      items: [
        {
          label: 'Bajar tus datos',
          effect: 'Reservas, turnos fijos y clientes, para abrir en Excel.',
          icon: DownloadSimpleIcon,
          href: '/settings/datos',
        },
      ],
    },
  ]

  return (
    <>
      <SettingsHeader title="Ajustes" back={false} />
      <SettingsIndex groups={groups} />
    </>
  )
}

function whatsappItem(w: WhatsappConnectionView | null): SettingsIndexGroup['items'][number] {
  const [value, tone]: [string, StatusTone] = !w
    ? ['Sin conectar', 'warning']
    : !w.connected
      ? ['Desconectado', 'warning']
      : w.enabled
        ? ['Contesta solo', 'success']
        : ['Apagado', 'neutral']
  return {
    label: 'Asistente de WhatsApp',
    effect: 'Contesta, muestra turnos libres y reserva por vos.',
    value,
    tone,
    plus: true,
    icon: WhatsappIcon,
    href: '/settings/whatsapp',
  }
}

/** Lo que pagás hoy, o en qué está la suscripción si no hay un monto que decir. */
function cuotaValue(
  sub: Awaited<ReturnType<typeof getSubscriptionState>> | null,
  pricing: ReturnType<typeof firstCuotaPricing>,
): string | undefined {
  if (!sub) return undefined
  if (sub.status === 'active' && pricing && canQuoteCourtCount(sub.billedCourts, pricing)) {
    const { monthlyEffectiveCents } = buildPriceBreakdown({
      billedCourts: sub.billedCourts,
      cycle: sub.billingCycle,
      plusMonthlyCents: sub.plus.enabled ? sub.plus.monthlyCents : 0,
      ...pricing,
    })
    return `${formatArs(monthlyEffectiveCents)} por mes`
  }
  if (sub.status === 'canceled') return 'Te diste de baja'
  return SUBSCRIPTION_STATUS_LABEL[sub.status]
}

/** Verde si anda, ámbar si hay un pago que resolver, rojo si se dio de baja. */
function cuotaTone(sub: Awaited<ReturnType<typeof getSubscriptionState>> | null): StatusTone {
  if (!sub) return 'neutral'
  switch (sub.status) {
    case 'active':
    case 'trialing':
      return 'success'
    case 'past_due':
    case 'free':
    case 'trial_expired':
      return 'warning'
    case 'suspended':
    case 'blocked':
    case 'canceled':
    case 'churned':
      return 'destructive'
  }
}
