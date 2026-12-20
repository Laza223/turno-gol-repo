import { formatArs } from '@/lib/format'
import type { EmailContent } from './index'
import { mailLink, renderLifecycleMail } from './lifecycle-layout'

export type AnnualRenewalData = {
  ownerName: string
  tenantName: string
  /** Día de la renovación (DD/MM/YYYY). */
  renewsOn: string
  /** Monto del débito en centavos, como lo tiene Mercado Pago. */
  amountCents?: number | null
}

/** 7 días antes de que se renueve un plan anual (A1): avisa el débito grande. */
export function renderAnnualRenewal(data: AnnualRenewalData): EmailContent {
  const amount =
    typeof data.amountCents === 'number' && data.amountCents > 0
      ? formatArs(data.amountCents)
      : null
  return renderLifecycleMail({
    subject: `El ${data.renewsOn} se renueva el plan anual de ${data.tenantName}`,
    preview: amount
      ? `Es un débito de ${amount} por Mercado Pago. Fijate que la tarjeta tenga límite.`
      : 'Sale el débito por Mercado Pago. Fijate que la tarjeta tenga límite.',
    ownerName: data.ownerName,
    body: [
      amount
        ? `El ${data.renewsOn} se renueva el plan anual de ${data.tenantName}. Ese día sale un débito de ${amount} por Mercado Pago.`
        : `El ${data.renewsOn} se renueva el plan anual de ${data.tenantName}. Ese día sale el débito por Mercado Pago.`,
      'Es un monto grande para una sola cuota. Fijate que la tarjeta tenga límite para ese día, así no se corta nada.',
    ],
    cta: { label: 'Ver mi plan', href: mailLink('/settings/facturacion', 'renovacion_anual') },
  })
}
