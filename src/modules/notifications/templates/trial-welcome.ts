import type { EmailContent } from './index'
import { mailLink, renderLifecycleMail } from './lifecycle-layout'

export type TrialWelcomeData = {
  ownerName: string
  tenantName: string
  /**
   * Días de prueba, SOLO cuando el alta los fija explícitamente (alta asistida
   * del super-admin para un piloto). El self-signup lo omite A PROPÓSITO: su
   * trial nace de `TRIAL_DAYS` y a los pilotos se les extiende DESPUÉS desde
   * soporte, cuando este mail ya salió. Decir un número que va a dejar de ser
   * cierto en horas es peor que no decirlo. Ausente, cero o negativo caen en la
   * frase sin número.
   */
  trialDays?: number
}

/**
 * Bienvenida (P0). Un solo botón (decisión del 2026-11-12): cargar los fijos,
 * que es lo que más rinde el primer día y la pregunta número uno de los dueños.
 * El alta ya terminó en "Compartir mi link", así que acá no se repite.
 */
export function renderTrialWelcome(data: TrialWelcomeData): EmailContent {
  // `content` llega del JSONB de `notifications`: el tipo no garantiza nada en
  // runtime (filas encoladas antes de sumar la clave).
  const days = typeof data.trialDays === 'number' && data.trialDays > 0 ? data.trialDays : null
  const trialLine =
    days === null
      ? 'Ya podés probar todo, sin tarjeta.'
      : `Tenés ${days === 1 ? '1 día de prueba' : `${days} días de prueba`} para probar todo, sin tarjeta.`

  return renderLifecycleMail({
    subject: `${data.tenantName} ya está en TurnoGol`,
    preview: 'Arrancá por los fijos. Los cargás una vez y aparecen solos todas las semanas.',
    ownerName: data.ownerName,
    body: [
      `${data.tenantName} ya está en TurnoGol. ${trialLine}`,
      'Lo que más rinde hoy es cargar tus fijos. Cada uno se carga una sola vez, con su día, su hora y su cancha, y desde ahí aparece solo en la grilla todas las semanas. Ese horario deja de ofrecerse online, así que nadie te lo pisa.',
    ],
    cta: { label: 'Cargar mis fijos', href: mailLink('/abonados', 'bienvenida') },
  })
}
