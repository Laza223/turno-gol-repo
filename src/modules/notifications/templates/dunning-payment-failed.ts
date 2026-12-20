import type { EmailContent } from './index'
import { mailLink, renderLifecycleMail } from './lifecycle-layout'

export type DunningPaymentFailedData = {
  ownerName: string
  tenantName: string
  /**
   * Día (DD/MM/YYYY) en que el panel pasa a solo lectura si no entra el pago
   * (`suspensionDateOf`). Ausente en filas viejas, que traían `retryDate`: esa
   * fecha la inventábamos nosotros (rechazo + 3 días) y no era la de Mercado
   * Pago, así que ya no se muestra.
   */
  suspendsOn?: string
}

/**
 * Primer cobro rechazado de una mora (M0). Sale una sola vez por mora: Mercado
 * Pago reintenta solo varias veces y antes cada rechazo repetía este mail.
 */
export function renderDunningPaymentFailed(data: DunningPaymentFailedData): EmailContent {
  const suspendsOn =
    typeof data.suspendsOn === 'string' && data.suspendsOn !== '' ? data.suspendsOn : null
  return renderLifecycleMail({
    subject: `No se pudo cobrar el plan de ${data.tenantName}`,
    preview: 'Todo sigue andando. Mercado Pago lo vuelve a intentar en los próximos días.',
    ownerName: data.ownerName,
    body: [
      `Mercado Pago no pudo cobrar el plan de ${data.tenantName}. Casi siempre es la tarjeta, por saldo, límite o vencimiento.`,
      'Tu complejo sigue andando igual. Mercado Pago vuelve a intentar el cobro solo en los próximos días, así que si fue saldo o límite, con resolverlo alcanza.' +
        (suspendsOn
          ? ` Si para el ${suspendsOn} no entra el pago, el panel pasa a solo lectura.`
          : ''),
      'Si la tarjeta venció o querés usar otra, podés pagar con otra tarjeta ahora. Se da de baja el débito anterior y Mercado Pago deja de reintentarlo.',
    ],
    cta: { label: 'Pagar con otra tarjeta', href: mailLink('/reactivar', 'mora_0') },
  })
}
