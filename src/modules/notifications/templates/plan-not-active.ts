import type { EmailContent } from './index'
import { mailLink, renderLifecycleMail } from './lifecycle-layout'

export type PlanNotActiveData = {
  ownerName: string
  tenantName: string
  /** Por qué se cortó: terminó la mora o venció lo que pagó antes de darse de baja. */
  reason: 'dunning' | 'canceled'
}

/**
 * El complejo dejó de pagar y pasó a `trial_expired`
 * (docs/producto/plan-y-suscripcion.md). Sus datos y los turnos confirmados
 * siguen; la ficha pública queda sin horarios y el panel en solo lectura.
 */
export function renderPlanNotActive(data: PlanNotActiveData): EmailContent {
  const why =
    data.reason === 'dunning'
      ? 'Pasaron 14 días sin que se pudiera cobrar el plan.'
      : 'Terminó el período que habías pagado.'
  return renderLifecycleMail({
    subject: `El plan de ${data.tenantName} no está activo`,
    preview: 'Tus datos y los turnos confirmados siguen. Todo vuelve apenas lo actives.',
    ownerName: data.ownerName,
    body: [
      `${why} Tus datos y los turnos ya confirmados siguen intactos. Podés cobrarlos, darlos por jugados o cancelarlos como siempre.`,
      'Mientras el plan no esté activo, la ficha de tu complejo se ve sin horarios, no se pueden reservar turnos online y el panel queda en solo lectura. Todo vuelve apenas lo actives.',
    ],
    cta: { label: 'Activar el plan', href: mailLink('/reactivar', 'plan_no_activo') },
  })
}
