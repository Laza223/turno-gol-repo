import {
  CheckCircleIcon,
  ClockIcon,
  GiftIcon,
  PauseCircleIcon,
  PencilLineIcon,
  ProhibitIcon,
  TrashIcon,
  TrendDownIcon,
  WarningCircleIcon,
  XCircleIcon,
} from '@phosphor-icons/react/ssr'
import { StatusBadge, type StatusBadgeVisual } from '@/components/ui/status-badge'
import type { TenantStatus } from '@/modules/billing/billing.types'

/**
 * Estado del tenant → visual, fuente única del panel de super-admin.
 *
 * B1 (2026-08-09) — ANTES había DOS `TenantStatusBadge`, cada uno con su propia
 * tabla de clases hardcodeadas:
 *
 *   `_components/tenant-status-badge.tsx`        (dashboard, con `count`)
 *   `tenants/_components/status-badge.tsx`       (lista y detalle de tenants)
 *
 * Mismo set de 8 estados, mismas etiquetas, y ya habían divergido en color: en
 * uno `suspended` era ámbar y en el otro rojo; `churned` era gris en uno y rojo
 * en el otro. El mismo complejo se veía de dos colores distintos según la
 * pantalla del panel.
 *
 * Encima ninguno de los dos pasaba por `StatusBadge`, que existe justamente
 * para imponer la regla de MASTER §1.4: **color + ícono + texto siempre juntos,
 * nunca color solo** (daltonismo). Los dos distinguían los 8 estados únicamente
 * por color de fondo. Ahora los tonos salen de `TONE_BADGE` y cada estado lleva
 * su ícono.
 *
 * La escalera del lifecycle (docs/producto/plan-y-suscripcion.md) se lee en el tono: sano (success) →
 * atención (warning) → terminal (destructive) → inerte (neutral).
 */
const TENANT_STATUS_VISUALS: Record<TenantStatus, StatusBadgeVisual> = {
  trialing: { icon: ClockIcon, label: 'Prueba', tone: 'info' },
  active: { icon: CheckCircleIcon, label: 'Activo', tone: 'success' },
  past_due: { icon: WarningCircleIcon, label: 'Pago vencido', tone: 'warning' },
  suspended: { icon: PauseCircleIcon, label: 'Suspendido', tone: 'warning' },
  blocked: { icon: ProhibitIcon, label: 'Bloqueado', tone: 'destructive' },
  canceled: { icon: XCircleIcon, label: 'Cancelado', tone: 'neutral' },
  churned: { icon: TrendDownIcon, label: 'Perdido', tone: 'destructive' },
  deleted: { icon: TrashIcon, label: 'Eliminado', tone: 'neutral' },
  // Prueba vencida, mora terminada o baja al final del período. `free` es el alias viejo.
  trial_expired: { icon: ClockIcon, label: 'Plan no activo', tone: 'warning' },
  free: { icon: GiftIcon, label: 'Gratis (viejo)', tone: 'info' },
  // Armado por TurnoGol antes de la visita; todavía sin dueño (migr. 127).
  draft: { icon: PencilLineIcon, label: 'Borrador', tone: 'neutral' },
}

/**
 * Badge de estado del tenant (los 8 de `tenant_status`, docs/producto/plan-y-suscripcion.md).
 *
 * `count` lo usa el dashboard para el desglose por estado ("Activo 12"); las
 * vistas de lista y detalle lo omiten.
 */
export function TenantStatusBadge({
  status,
  count,
  className,
}: {
  status: TenantStatus
  count?: number
  className?: string
}) {
  const visual = TENANT_STATUS_VISUALS[status]
  if (count === undefined) return <StatusBadge visual={visual} className={className} />

  return (
    <StatusBadge visual={{ ...visual, label: `${visual.label} ${count}` }} className={className} />
  )
}
