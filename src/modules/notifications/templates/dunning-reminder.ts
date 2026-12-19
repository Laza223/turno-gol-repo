import type { EmailContent } from './index'
import { mailLink, renderLifecycleMail } from './lifecycle-layout'

export type DunningReminderData = {
  ownerName: string
  tenantName: string
  /** 1 = día 3 de la mora (M1). 2 = día 6, el barrido siguiente la pasa a solo lectura (M2). */
  step: 1 | 2
  /** Día (DD/MM/YYYY) en que el panel pasa a solo lectura (`suspensionDateOf`). */
  suspendsOn?: string
}

/**
 * Recordatorios de una mora todavía abierta (`past_due`). Los manda el barrido
 * de `dunning-retry` una vez por mora cada uno (`event_key`); si el pago entra
 * antes, el complejo ya no está en `past_due` y no salen.
 */
export function renderDunningReminder(data: DunningReminderData): EmailContent {
  const pay = { label: 'Pagar con otra tarjeta', href: mailLink('/reactivar', `mora_${data.step}`) }

  if (data.step === 2) {
    return renderLifecycleMail({
      subject: `Mañana se pausa el panel de ${data.tenantName}`,
      preview: 'Tu ficha deja de verse y no vas a poder cargar turnos nuevos. Todavía llegás.',
      ownerName: data.ownerName,
      body: [
        `Seguimos sin poder cobrar el plan de ${data.tenantName}. Si no entra el pago, mañana pasa esto.`,
        {
          list: [
            'Tu ficha deja de verse en TurnoGol y nadie puede reservar online.',
            'El panel queda para mirar. No vas a poder cargar turnos nuevos.',
            'Tus jugadores no pierden sus turnos confirmados.',
          ],
        },
      ],
      cta: pay,
    })
  }

  const suspendsOn =
    typeof data.suspendsOn === 'string' && data.suspendsOn !== '' ? data.suspendsOn : null
  return renderLifecycleMail({
    subject: `El cobro de ${data.tenantName} sigue pendiente`,
    preview: suspendsOn
      ? `Seguís con todo andando hasta el ${suspendsOn}.`
      : 'Tu complejo sigue andando normal por ahora.',
    ownerName: data.ownerName,
    body: [
      suspendsOn
        ? `Todavía no se pudo cobrar el plan de ${data.tenantName}. Tu complejo funciona normal hasta el ${suspendsOn}.`
        : `Todavía no se pudo cobrar el plan de ${data.tenantName}. Por ahora tu complejo funciona normal.`,
      'Si es la tarjeta, pagalo con otra y queda resuelto hoy.',
    ],
    cta: pay,
  })
}
