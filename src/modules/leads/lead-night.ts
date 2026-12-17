import { effectiveCloseMins, startLabelFromMins } from '@/shared/time/operating-day'
import type { LeadDraft } from './lead.schema'

/** Últimos seis turnos. El ejemplo de las 21 se mueve al turno visible más cercano. */
export function nightPreview(draft: LeadDraft) {
  const { openHour, closeHour } = draft.schedule ?? { openHour: 18, closeHour: 0 }
  const open = startLabelFromMins(openHour * 60)
  const close = startLabelFromMins(closeHour * 60)
  const end = effectiveCloseMins(open, close, true) / 60
  const first = Math.max(openHour, end - 6)
  const hours = Array.from({ length: end - first }, (_, i) => startLabelFromMins((first + i) * 60))
  const turn = startLabelFromMins(Math.max(first, Math.min(21, end - 1)) * 60)
  const courts = draft.courts === '8+' ? 8 : Number(draft.courts ?? 3)
  return { hours, turn, courts, bookingCourt: Math.min(2, courts), open, close }
}
