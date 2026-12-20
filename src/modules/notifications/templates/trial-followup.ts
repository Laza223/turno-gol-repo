import type { EmailContent } from './index'
import { mailLink, renderLifecycleMail, supportWhatsapp } from './lifecycle-layout'

export type TrialFollowupData = {
  ownerName: string
  tenantName: string
  /**
   * 1 = día 2, sin fijos ni turnos cargados a mano (P1).
   * 2 = día 5, sin ninguna reserva online (P2).
   * 3 = día 12, sin turnos nuevos en 7 días (P3).
   */
  step: 1 | 2 | 3
  /** Días de prueba que quedan (solo P3). */
  daysLeft?: number
}

/**
 * Seguimiento de la prueba para el complejo que no arrancó. Lo manda el barrido
 * de `lifecycle-emails` una vez cada uno (`event_key`), solo si el dato que
 * motiva el mail sigue faltando.
 */
export function renderTrialFollowup(data: TrialFollowupData): EmailContent {
  if (data.step === 1) {
    return renderLifecycleMail({
      subject: '¿Tus fijos siguen en el cuaderno?',
      preview: 'Mandanos una foto y te los dejamos cargados en la grilla.',
      ownerName: data.ownerName,
      body: [
        `Los fijos son lo primero que se ordena con TurnoGol, y en ${data.tenantName} todavía no hay ninguno cargado.`,
        'Si los tenés en un cuaderno o en una planilla, no hace falta que los pases a mano. Mandanos una foto por WhatsApp y te los dejamos cargados. Desde ahí aparecen solos en tu grilla cada semana y ves quién pagó y quién no.',
      ],
      cta: {
        label: 'Mandar la foto por WhatsApp',
        href: supportWhatsapp(
          `Hola, soy de ${data.tenantName}. Les mando la foto de mis fijos para que los carguen.`,
        ),
      },
      after: ['Si preferís hacerlo vos, en Fijos podés pegar la planilla entera.'],
      helpLine: false,
    })
  }

  if (data.step === 2) {
    return renderLifecycleMail({
      subject: 'Que el próximo turno te entre solo',
      preview: 'Subí tus horarios libres al estado. El jugador reserva sin bajar ninguna app.',
      ownerName: data.ownerName,
      body: [
        `Todavía no te entró ninguna reserva online en ${data.tenantName}. Casi siempre es porque los jugadores no saben que pueden reservar así.`,
        'Lo más rápido es mostrar los huecos del día. En Hoy tenés un botón que arma la imagen con tus horarios libres, lista para el estado de WhatsApp o una historia de Instagram. Subila con tu link de reservas. El que quiere jugar entra, elige cancha y horario, y el turno cae directo en tu grilla, sin bajar ninguna app.',
      ],
      cta: { label: 'Armar la imagen de hoy', href: mailLink('/dashboard', 'prueba_link') },
      after: ['Al que te sigue escribiendo por WhatsApp le cargás el turno vos, como siempre.'],
    })
  }

  const days = typeof data.daysLeft === 'number' && data.daysLeft > 0 ? data.daysLeft : null
  return renderLifecycleMail({
    subject: '¿Te trabaste con algo?',
    preview: 'Contanos por WhatsApp y lo dejamos andando con vos.',
    ownerName: data.ownerName,
    body: [
      `En la última semana no se cargaron turnos en ${data.tenantName}. A veces es falta de tiempo y a veces algo no cerró.`,
      'Contanos qué pasó y lo resolvemos con vos por WhatsApp. Si te sirve, te cargamos los fijos y te dejamos la grilla como la tenés en el cuaderno.',
    ],
    cta: {
      label: 'Escribir por WhatsApp',
      href: supportWhatsapp(`Hola, soy de ${data.tenantName}. Me trabé con `),
    },
    after: days
      ? [days === 1 ? 'Te queda 1 día de prueba.' : `Te quedan ${days} días de prueba.`]
      : [],
    helpLine: false,
  })
}
