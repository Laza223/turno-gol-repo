import type { EmailContent } from './index'
import { mailLink, renderLifecycleMail } from './lifecycle-layout'

export type TrialExpiredData = {
  ownerName: string
  tenantName: string
}

/**
 * Terminó la prueba sin pago y `runExpireTrials` pasó el complejo a
 * `trial_expired` (docs/producto/plan-y-suscripcion.md). No se borra nada: la
 * ficha sigue visible sin horarios, el panel queda en solo lectura y los turnos
 * ya confirmados se pueden operar. El plan vuelve cuando se acredita el pago
 * (`onPaymentApproved`), no al tocar el botón.
 */
export function renderTrialExpired(data: TrialExpiredData): EmailContent {
  return renderLifecycleMail({
    subject: `Terminó tu prueba. ${data.tenantName} sigue en TurnoGol`,
    preview: 'No se borró nada. Activá el plan y vuelven las reservas online.',
    ownerName: data.ownerName,
    body: [
      `Terminó la prueba de ${data.tenantName}. No se borró nada. Tus canchas, precios, fijos y turnos confirmados siguen donde estaban.`,
      'Hasta que actives el plan, tu ficha se ve sin horarios y nadie puede reservar online. En el panel podés mirar todo y operar los turnos que ya tenías (cobrarlos, darlos por jugados o cancelarlos), pero no cargar nuevos.',
      'Apenas entra el pago, todo vuelve a andar.',
    ],
    cta: { label: 'Activar el plan', href: mailLink('/reactivar', 'prueba_terminada') },
  })
}
