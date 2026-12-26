'use client'

import Link from 'next/link'
import { TRIAL_DAYS } from '@/shared/constants'
import { buttonVariants } from '@/components/ui/button'
import { Notice } from '@/components/ui/notice'
import type { StaffRole } from '@/modules/staff/roles'

/**
 * La banda de estado de la cuenta, arriba de toda pantalla del panel. Es solo
 * para lo que corta o puede cortar el servicio (servicio degradado, pago
 * fallido, suscripción cancelada, solo lectura). El período de prueba NO va
 * acá desde el 2026-09-24: vive en el pie del riel, arriba de Ayuda
 * (`admin-sidebar.tsx`), porque una banda de 90 días le comía a cada vista el
 * alto de un renglón de trabajo.
 */
/**
 * Por qué el complejo está en solo lectura y hasta cuándo. Desde el freemium
 * (2026-11-08) el único origen es la mora: la prueba vencida baja al plan gratis.
 */
export type ReadOnlyNotice = { origin: 'dunning'; until: string | null }

/**
 * `trial_expired`: si el complejo pagó alguna vez. Cambia el título del banner
 * ("terminó tu prueba" o "tu plan no está activo"). Lo arma el layout de (admin).
 */
export type ExpiredNotice = { everPaid: boolean }

interface StatusBannerProps {
  tenantStatus: string
  periodEnd: string | null
  /**
   * Solo para `past_due`: cuándo pasa a solo lectura (`suspensionInstantOf`).
   * No es `periodEnd`, que en mora queda en el período que no se pudo cobrar.
   */
  suspendsAt?: string | null
  /** Solo para `suspended`. Sin valor, se usa el texto de la mora. */
  readOnly?: ReadOnlyNotice | null
  /** Rol del staff logueado: solo el dueño ve el botón de pagar. */
  staffRole?: StaffRole
  /** Solo para `trial_expired`. Sin valor se trata como "nunca pagó". */
  expired?: ExpiredNotice | null
  /**
   * Override para Storybook/tests: por default lee `NEXT_PUBLIC_SERVICE_DEGRADED`
   * (deploy-playbook.md — toggle sin redeploy de código). Nadie en la app real
   * pasa esta prop; el default preserva el comportamiento exacto de siempre.
   */
  serviceDegraded?: boolean
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('es-AR', { day: 'numeric', month: 'long' })
}

/**
 * Igual que `formatDate`, pero con la zona fija: el banner se renderiza en el
 * servidor (UTC) y se hidrata en el navegador (ART), y una fecha de corte
 * cerca de la medianoche daría un día distinto en cada lado.
 */
function formatArtDate(iso: string): string {
  return new Date(iso).toLocaleDateString('es-AR', {
    day: 'numeric',
    month: 'long',
    timeZone: 'America/Argentina/Buenos_Aires',
  })
}

/**
 * El botón de la banda (avisos, 2026-12-04): píldora de contorno, a la derecha en la compu y
 * debajo del texto en el teléfono. Mide 48 px en el teléfono: antes era un link subrayado de
 * 71 × 20 px (F-015, QA de producción 2026-08-17), y "Activar plan" es el camino por el que el
 * complejo empieza a pagar.
 */
function BandCta({ children }: { children: string }) {
  return (
    <Link href="/reactivar" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
      {children}
    </Link>
  )
}

export function StatusBanner({
  tenantStatus,
  periodEnd,
  suspendsAt,
  readOnly,
  staffRole,
  expired,
  serviceDegraded = process.env.NEXT_PUBLIC_SERVICE_DEGRADED === 'true',
}: StatusBannerProps) {
  // Priority 1: Service degraded
  if (serviceDegraded) {
    return (
      <Notice band tone="warning" title="Estamos teniendo un problema técnico.">
        Algunas funciones pueden fallar mientras lo arreglamos.
      </Notice>
    )
  }

  // Priority 2: Past due
  if (tenantStatus === 'past_due') {
    return (
      <Notice
        band
        tone="error"
        title="No pudimos cobrar tu último pago."
        action={staffRole === 'admin' ? <BandCta>Actualizar pago</BandCta> : undefined}
      >
        {suspendsAt ? (
          <>
            Actualizá el medio de pago antes del <strong>{formatArtDate(suspendsAt)}</strong>. Si
            no, vas a poder ver tus datos pero no cargar ni modificar nada.
          </>
        ) : (
          'Actualizá el medio de pago para seguir usando el panel con normalidad.'
        )}
        {staffRole !== 'admin' && ' Avisale al dueño del complejo.'}
      </Notice>
    )
  }

  // Priority 3: Canceled (voluntary, ENS-25/26). El acceso sigue intacto
  // hasta `periodEnd` — el hard-lock del layout NO incluye `canceled` (el
  // sweep `canceled → blocked` recién corta el acceso cuando vence el
  // período; `blocked` sí sigue en el hard-lock).
  if (tenantStatus === 'canceled' && periodEnd) {
    return (
      <Notice
        band
        tone="warning"
        title="Cancelaste tu suscripción."
        action={staffRole === 'admin' ? <BandCta>Reactivar</BandCta> : undefined}
      >
        Tenés acceso hasta el <strong>{formatDate(periodEnd)}</strong>. Podés reactivarla cuando
        quieras.
      </Notice>
    )
  }

  // Priority 4: Solo lectura (`suspended`). Desde 2026-10-22 el panel se ve
  // pero no se opera: la prueba vencida y la mora entran acá
  // (`docs/producto/plan-y-suscripcion.md`). La
  // salida es `/reactivar`, que es solo del dueño: el encargado lee a quién
  // avisarle en lugar de un botón que lo rebotaría.
  if (tenantStatus === 'suspended') {
    return (
      <Notice
        band
        tone="error"
        role="status"
        title="Tu cuenta está pausada por falta de pago."
        action={staffRole === 'admin' ? <BandCta>Actualizar pago</BandCta> : undefined}
      >
        Podés ver tus datos, pero no cargar ni modificar nada.
        {readOnly?.until && (
          <>
            {' '}
            Si no lo activás antes del <strong>{formatArtDate(readOnly.until)}</strong>, el plan
            queda no activo. No se borra nada.
          </>
        )}
        {staffRole !== 'admin' && ' Avisale al dueño del complejo.'}
      </Notice>
    )
  }

  // Priority 5: `trial_expired` (docs/producto/plan-y-suscripcion.md).
  // Banda fija y sobria, sin tono punitivo: dice el estado, tranquiliza sobre los
  // datos y los turnos confirmados, y deja un solo botón. `free` es el alias viejo.
  // Azul de "dato" (avisos, 2026-12-04): deja el celeste propio, que estaba fuera de los tonos.
  if (tenantStatus === 'trial_expired' || tenantStatus === 'free') {
    const everPaid = expired?.everPaid === true
    return (
      <Notice
        band
        tone="info"
        role="status"
        title={everPaid ? 'Tu plan no está activo.' : `Terminó tu prueba de ${TRIAL_DAYS} días.`}
        action={staffRole === 'admin' ? <BandCta>Activar plan</BandCta> : undefined}
      >
        Tus datos y los turnos confirmados siguen. Las reservas online y la carga de turnos nuevos
        están pausadas hasta que actives el plan.
        {staffRole !== 'admin' && ' Avisale al dueño del complejo.'}
      </Notice>
    )
  }

  return null
}
