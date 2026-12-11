import type { LeadDraft } from './lead.schema'

function joinEs(items: string[]): string {
  if (items.length <= 1) return items.join('')
  return `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}`
}

/** "17", "medianoche" o "la 1 de la mañana": como lo dice un dueño, no como lo guarda la base. */
export function hourLabel(hour: number): string {
  if (hour === 0) return 'medianoche'
  if (hour <= 4) return hour === 1 ? 'la 1 de la mañana' : `las ${hour} de la mañana`
  return `las ${hour}`
}

export function courtsLabel(draft: LeadDraft): string | null {
  if (!draft.courts) return null
  const amount =
    draft.courts === '8+'
      ? 'más de 7 canchas'
      : draft.courts === '1'
        ? '1 cancha'
        : `${draft.courts} canchas`
  if (!draft.formats?.length) return amount
  const sizes = joinEs([...draft.formats].sort((a, b) => a - b).map((f) => `fútbol ${f}`))
  return `${amount} de ${sizes}`
}

export function scheduleLabel(draft: LeadDraft): string | null {
  if (!draft.schedule) return null
  return `de ${hourLabel(draft.schedule.openHour)} a ${hourLabel(draft.schedule.closeHour)}`
}

/**
 * Mensaje que queda escrito en el WhatsApp del dueño. Voz de él, en primera persona, y sin
 * nombrar a nadie de TurnoGol. Con lo que falte del borrador igual sale un mensaje que se entiende.
 */
export function buildLeadWhatsappMessage(draft: LeadDraft): string {
  const parts: string[] = []
  parts.push(
    draft.name ? `Hola, tengo el complejo ${draft.name}.` : 'Hola, tengo un complejo de fútbol.',
  )
  const courts = courtsLabel(draft)
  const schedule = scheduleLabel(draft)
  const verb = draft.courts === '1' ? 'Es' : 'Son'
  if (courts && schedule) parts.push(`${verb} ${courts} y abrimos ${schedule}.`)
  else if (courts) parts.push(`${verb} ${courts}.`)
  else if (schedule) parts.push(`Abrimos ${schedule}.`)
  parts.push('Quiero probar TurnoGol los 30 días gratis.')
  return parts.join(' ')
}
