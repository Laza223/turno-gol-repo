import type { Suspension, SuspensionReason } from './suspension.types'

/** Lo que lee la persona suspendida, después de "El motivo es". */
const REASON_TEXT: Record<SuspensionReason, string> = {
  aggression: 'agresión o amenaza a otra persona',
  no_show: 'que te sumaste a un partido y no fuiste',
  offensive: 'un apodo, una foto o un nombre que ofende',
  whatsapp_spam: 'que molestaste a otra persona por WhatsApp',
  underage: 'que parece que tenés menos de 18 años, y RIVAL es para mayores',
  foreign_booking: 'que usaste un turno que no era tuyo',
}

const DAY = new Intl.DateTimeFormat('es-AR', {
  day: 'numeric',
  month: 'long',
  timeZone: 'America/Argentina/Buenos_Aires',
})

/** "Tu cuenta está suspendida en RIVAL hasta el 30 de diciembre." */
export function suspensionTitle(s: Suspension): string {
  return s.endsAt
    ? `Tu cuenta está suspendida en RIVAL hasta el ${DAY.format(s.endsAt)}.`
    : 'Tu cuenta está suspendida en RIVAL, sin fecha de fin.'
}

export function suspensionReasonText(s: Suspension): string {
  return `El motivo es ${REASON_TEXT[s.reason]}.`
}
