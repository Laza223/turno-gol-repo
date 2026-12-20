import type { EmailContent } from './index'
import { mailLink, renderLifecycleMail, supportWhatsapp, type MailButton } from './lifecycle-layout'

export type ExpiredFollowupData = {
  ownerName: string
  tenantName: string
  /**
   * 1 = 3 días después de quedar sin plan (E1).
   * 2 = 7 días después (E2; no sale si vino de una baja voluntaria).
   * 3 = 21 días después, el último (E3).
   */
  step: 1 | 2 | 3
  /** Clics en WhatsApp o teléfono de la ficha desde que quedó sin plan (E1). */
  contactClicks?: number
  /** Vino de la mora: ya pagó alguna vez (E2b). */
  fromDunning?: boolean
}

function choice(tenantName: string, label: string, reason: string): MailButton {
  return { label, href: supportWhatsapp(`Hola, soy de ${tenantName}. ${reason}`) }
}

/**
 * Seguimiento del complejo que quedó con el plan no activo (`trial_expired`).
 * Lo manda el barrido de `lifecycle-emails` una vez cada uno (`event_key` atado
 * al vencimiento), solo mientras siga sin plan.
 */
export function renderExpiredFollowup(data: ExpiredFollowupData): EmailContent {
  const activate = {
    label: 'Activar el plan',
    href: mailLink('/reactivar', `vencido_${data.step}`),
  }
  const name = data.tenantName

  if (data.step === 1) {
    const clicks = typeof data.contactClicks === 'number' ? data.contactClicks : 0
    if (clicks > 0) {
      const times = clicks === 1 ? '1 vez' : `${clicks} veces`
      return renderLifecycleMail({
        subject: `${clicks === 1 ? 'Una vez quisieron' : `${clicks} veces quisieron`} escribirte desde tu ficha`,
        preview: 'Eran jugadores buscando cancha. Tu ficha no les mostró horarios.',
        ownerName: data.ownerName,
        body: [
          `Desde que se pausó el plan, tocaron ${times} el botón para escribirte o llamarte desde la ficha de ${name}. Eran jugadores buscando cancha que no encontraron horarios para reservar.`,
          'Cada uno pudo haber sido un turno que entraba solo a tu grilla. Con el plan activo vuelven los horarios y el jugador reserva sin escribirte.',
        ],
        cta: activate,
      })
    }
    return renderLifecycleMail({
      subject: 'Tu ficha sigue en TurnoGol, pero sin horarios',
      preview: 'El jugador que te busca ve tu complejo y no puede reservar.',
      ownerName: data.ownerName,
      body: [
        `El jugador que busca cancha en TurnoGol todavía encuentra ${name}, pero al final de la lista y sin horarios. Ve tu nombre, tu dirección y tus fotos, y para reservar tiene que escribirte.`,
        'Tus fijos tampoco suman semanas nuevas. Los que ya estaban en la grilla siguen, y cuando se terminan dejan de aparecer hasta que actives el plan.',
      ],
      cta: activate,
    })
  }

  if (data.step === 2) {
    if (data.fromDunning === true) {
      return renderLifecycleMail({
        subject: `¿Qué pasó con el plan de ${name}?`,
        preview: 'Si fue la tarjeta, se arregla rápido. Tocá una opción.',
        ownerName: data.ownerName,
        body: [
          `${name} usó TurnoGol hasta que se cortó el débito. Si fue un tema de la tarjeta, se arregla rápido. Tocá la opción que más se parezca y te contestamos por WhatsApp.`,
        ],
        choices: [
          choice(name, 'Se cortó por la tarjeta', 'Se cortó el débito por la tarjeta.'),
          choice(
            name,
            'Bajó el movimiento, es temporada baja',
            'Bajó el movimiento, es temporada baja.',
          ),
          choice(name, 'Me pareció caro', 'Me pareció caro.'),
          choice(name, 'Me pasé a otro sistema', 'Me pasé a otro sistema.'),
          choice(name, 'Otra cosa', 'Te cuento qué pasó.'),
        ],
        helpLine: false,
      })
    }
    return renderLifecycleMail({
      subject: '¿Qué te frenó con TurnoGol?',
      preview: 'Tocá una opción y te contestamos nosotros por WhatsApp.',
      ownerName: data.ownerName,
      body: [
        `Nos sirve mucho saber por qué ${name} no siguió. Tocá la que más se parezca. Se abre WhatsApp con el mensaje escrito, lo mandás y te contestamos nosotros.`,
      ],
      choices: [
        choice(name, 'No tuve tiempo de cargar todo', 'No tuve tiempo de cargar todo.'),
        choice(name, 'Mis jugadores no reservan online', 'Mis jugadores no reservan online.'),
        choice(name, 'Me pareció caro', 'Me pareció caro.'),
        choice(name, 'Le faltaba algo que necesito', 'Le faltaba algo que necesito.'),
        choice(name, 'Otra cosa', 'Te cuento qué pasó.'),
      ],
      helpLine: false,
    })
  }

  return renderLifecycleMail({
    subject: `${name} te espera en TurnoGol`,
    preview: 'Es el último mail que te mandamos sobre el plan. Está todo como lo dejaste.',
    ownerName: data.ownerName,
    body: [
      'Este es el último mail que te mandamos sobre el plan.',
      `${name} queda en TurnoGol como lo dejaste, con tus canchas, precios y fijos. El día que quieras volver, activás el plan y apenas entra el pago vuelven los horarios y las reservas online.`,
    ],
    cta: activate,
    after: ['Si algo no te cerró, contanos por WhatsApp. Lo leemos todo.'],
  })
}
