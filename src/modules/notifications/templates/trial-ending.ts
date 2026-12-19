import type { EmailContent } from './index'
import { mailLink, renderLifecycleMail, supportWhatsapp } from './lifecycle-layout'

export type TrialEndingData = {
  ownerName: string
  tenantName: string
  daysLeft: number
  /** Fin de la prueba, "DD/MM/YYYY" en hora argentina. Ausente en filas viejas. */
  endsOn?: string
  /** Lo que hizo el complejo en la prueba. Ausente en filas viejas: va la versión sin números. */
  activity?: { staffBookings: number; fijos: number; onlineBookings: number }
  /**
   * Ya tocó "Activar plan" (tiene débito cargado en Mercado Pago). Sigue en
   * `trialing` hasta el primer cobro, así que el barrido le avisa igual: a ese
   * dueño no se le puede decir "si no activás el plan".
   */
  subscribed?: boolean
}

const n = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0)
const plural = (count: number, one: string, many: string): string =>
  `${count} ${count === 1 ? one : many}`

/**
 * Avisos de fin de prueba (P4 a los 7 días, P5 el día anterior). El de 7 días
 * tiene dos versiones: al que usó TurnoGol se le cuenta lo que hizo; al que no
 * cargó nada se le ofrece cargarle los fijos. El del último día dice qué se pausa
 * mañana y que no se borra nada.
 */
export function renderTrialEnding(data: TrialEndingData): EmailContent {
  const days = Math.max(1, Math.round(n(data.daysLeft)))
  const endsOn = typeof data.endsOn === 'string' && data.endsOn !== '' ? data.endsOn : null
  const activate = mailLink('/settings/facturacion', days <= 1 ? 'prueba_1_dia' : 'prueba_7_dias')

  if (data.subscribed === true) {
    const when = days <= 1 ? 'mañana' : endsOn ? `el ${endsOn}` : 'cuando termine la prueba'
    return renderLifecycleMail({
      subject: endsOn
        ? `Tu plan de ${data.tenantName} arranca el ${endsOn}`
        : `Tu plan de ${data.tenantName} arranca cuando termine la prueba`,
      preview: 'Si ya confirmaste el débito en Mercado Pago, no tenés que hacer nada.',
      ownerName: data.ownerName,
      body: [
        `Ya elegiste el plan de ${data.tenantName}. Si confirmaste el débito en Mercado Pago, no tenés que hacer nada. El primer cobro sale ${when} y seguís igual.`,
        'Si no llegaste a confirmarlo, terminalo desde Facturación antes de esa fecha, así no se pausan las reservas online.',
      ],
      cta: { label: 'Ver mi plan', href: activate },
    })
  }

  if (days <= 1) {
    return renderLifecycleMail({
      subject: `Mañana se pausan las reservas online de ${data.tenantName}`,
      preview: 'Tus datos quedan guardados. Activá hoy y todo sigue igual.',
      ownerName: data.ownerName,
      body: [
        `Mañana termina la prueba de ${data.tenantName}. Si no activás el plan, a partir de mañana pasa esto.`,
        {
          list: [
            'Tu ficha se sigue viendo, pero sin horarios, y nadie puede reservar online.',
            'Aparecés al final del buscador de TurnoGol.',
            'El panel queda para mirar. Podés operar los turnos que ya tenés, pero no cargar nuevos ni cambiar precios.',
            'Tus fijos dejan de sumar semanas nuevas a la grilla.',
          ],
        },
        'Lo que ya está no se pierde. Tus datos y los turnos confirmados quedan como están.',
      ],
      cta: { label: 'Activar el plan', href: activate },
    })
  }

  const a = data.activity
  const used = a !== undefined && n(a.staffBookings) + n(a.fijos) + n(a.onlineBookings) > 0
  const noCharge = endsOn
    ? `El ${endsOn} termina la prueba. Si activás el plan hoy, no se cobra nada hasta ese día, así que no perdés ninguno de los días que te quedan.`
    : 'Si activás el plan hoy, no se cobra nada hasta que termine la prueba, así que no perdés ninguno de los días que te quedan.'

  if (a !== undefined && !used) {
    return renderLifecycleMail({
      subject: `Te quedan ${plural(days, 'día', 'días')} para probar TurnoGol`,
      preview: 'Todavía llegás a ver una reserva online entrar sola.',
      ownerName: data.ownerName,
      body: [
        `A la prueba de ${data.tenantName} le ${days === 1 ? 'queda' : 'quedan'} ${plural(days, 'día', 'días')} y todavía no hay turnos cargados ni reservas online. Alcanza de sobra para verlo andar con tus jugadores.`,
        'Hacé esto esta semana. Mandanos por WhatsApp la foto de tus fijos y te los dejamos cargados. Vos solo compartís tu link en el estado.',
      ],
      cta: {
        label: 'Mandar la foto por WhatsApp',
        href: supportWhatsapp(
          `Hola, soy de ${data.tenantName}. Les mando la foto de mis fijos para que los carguen.`,
        ),
      },
      after: ['Si al final no seguís, no se borra nada.'],
      helpLine: false,
    })
  }

  const body: string[] = []
  if (a !== undefined) {
    const online = n(a.onlineBookings)
    // Solo lo que hay: "cargó 5 turnos y 0 fijos" suena a reproche.
    const loaded = [
      n(a.staffBookings) > 0 ? plural(n(a.staffBookings), 'turno', 'turnos') : null,
      n(a.fijos) > 0 ? plural(n(a.fijos), 'fijo', 'fijos') : null,
    ].filter((x): x is string => x !== null)
    body.push(
      (loaded.length > 0
        ? `En estas semanas ${data.tenantName} cargó ${loaded.join(' y ')} en TurnoGol.`
        : `En estas semanas ${data.tenantName} empezó a usar TurnoGol.`) +
        (online > 0
          ? ` Además te ${online === 1 ? 'entró' : 'entraron'} ${plural(online, 'reserva online', 'reservas online')} sin contestar un solo mensaje.`
          : ''),
    )
  }
  body.push(noCharge)

  return renderLifecycleMail({
    subject: `Te ${days === 1 ? 'queda' : 'quedan'} ${plural(days, 'día', 'días')} de prueba en ${data.tenantName}`,
    preview: endsOn
      ? `Activá hoy y el primer débito sale recién el ${endsOn}. No perdés ningún día.`
      : 'Activá hoy y el primer débito sale recién cuando termina la prueba.',
    ownerName: data.ownerName,
    body,
    cta: { label: 'Activar el plan', href: activate },
    after: [
      'El débito es automático por Mercado Pago y lo das de baja cuando quieras desde Facturación.',
    ],
  })
}
