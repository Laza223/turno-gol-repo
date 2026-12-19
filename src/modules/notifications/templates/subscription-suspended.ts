import type { EmailContent } from './index'
import { mailLink, renderLifecycleMail } from './lifecycle-layout'

export type SubscriptionSuspendedData = {
  ownerName: string
  tenantName: string
}

/**
 * Día 7 de mora (M3): el complejo pasa a `suspended`. Panel en solo lectura y la
 * ficha deja de aparecer (no está en `VISIBLE_TENANT_STATUSES`). La salida es
 * `/reactivar`, que crea un débito nuevo y cancela el viejo.
 */
export function renderSubscriptionSuspended(data: SubscriptionSuspendedData): EmailContent {
  return renderLifecycleMail({
    subject: `El panel de ${data.tenantName} quedó en pausa`,
    preview: 'Tus datos están intactos. Activá con otra tarjeta y vuelve todo.',
    ownerName: data.ownerName,
    body: [
      `No pudimos cobrar el plan de ${data.tenantName}, así que el panel quedó en solo lectura y tu ficha dejó de verse en TurnoGol. Tus datos y los turnos confirmados de tus jugadores siguen intactos.`,
      'Para volver, activá el plan con otra tarjeta o con la misma ya con saldo. Apenas entra el pago, todo vuelve a andar.',
    ],
    cta: { label: 'Volver a activar el plan', href: mailLink('/reactivar', 'mora_pausa') },
    after: ['No se borra nada mientras tanto.'],
  })
}
