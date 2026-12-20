import { formatArs } from '@/lib/format'
import type { EmailContent } from './index'
import { mailLink, renderLifecycleMail } from './lifecycle-layout'

export type TrialFirstChargeData = {
  ownerName: string
  tenantName: string
  /** Fin de la prueba (DD/MM/YYYY): el día del primer débito. */
  endsOn: string
  /**
   * `true`: el débito quedó autorizado en Mercado Pago (P6).
   * `false`: tocó "Activar plan" pero no terminó en Mercado Pago (P6b).
   */
  authorized: boolean
  /** Monto del débito en centavos, como lo tiene Mercado Pago (solo P6). */
  amountCents?: number | null
  /** 'mensual' | 'anual' (solo P6). */
  cycle?: 'mensual' | 'anual'
}

/**
 * Faltan 3 días o menos y el complejo ya tocó "Activar plan". Reemplaza los
 * avisos de 7 y 1 día, que hablan de activar: a este dueño le sirve saber
 * cuándo sale el débito, o que le faltó confirmarlo.
 */
export function renderTrialFirstCharge(data: TrialFirstChargeData): EmailContent {
  const plan = mailLink(
    '/settings/facturacion',
    data.authorized ? 'primer_debito' : 'falta_confirmar',
  )

  if (!data.authorized) {
    return renderLifecycleMail({
      subject: `Te faltó un paso para activar ${data.tenantName}`,
      preview: 'Elegiste tu plan pero no se confirmó en Mercado Pago.',
      ownerName: data.ownerName,
      body: [
        `Elegiste tu plan, pero la activación no se terminó de confirmar en Mercado Pago. Sin eso, el ${data.endsOn} se pausan las reservas online.`,
        `Terminalo ahora. No se cobra nada hasta el ${data.endsOn}.`,
      ],
      cta: { label: 'Terminar la activación', href: plan },
    })
  }

  const amount =
    typeof data.amountCents === 'number' && data.amountCents > 0
      ? formatArs(data.amountCents)
      : null
  const charge = amount
    ? `El ${data.endsOn} sale el primer débito de ${amount}${data.cycle ? ` (${data.cycle})` : ''} por Mercado Pago.`
    : `El ${data.endsOn} sale el primer débito por Mercado Pago.`
  return renderLifecycleMail({
    subject: `Tu plan arranca el ${data.endsOn}`,
    preview: amount
      ? `Ese día sale el primer débito de ${amount} por Mercado Pago. No tenés que hacer nada.`
      : 'Ese día sale el primer débito por Mercado Pago. No tenés que hacer nada.',
    ownerName: data.ownerName,
    body: [
      `Ya activaste el plan de ${data.tenantName}, así que cuando termine la prueba seguís igual.`,
      `${charge} Fijate que la tarjeta tenga saldo o límite para ese día, así no se corta nada.`,
    ],
    cta: { label: 'Ver mi plan', href: plan },
  })
}
