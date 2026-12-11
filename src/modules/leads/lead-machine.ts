import { LEAD_STEPS, type LeadDraft, type LeadStep } from './lead.schema'

/**
 * Primer paso con respuesta pendiente: de ahí retoma quien vuelve con un borrador.
 * Sin ninguna respuesta se arranca por la entrada, no por la mitad.
 */
export function firstIncompleteStep(draft: LeadDraft): LeadStep {
  if (!draft.pain && !draft.courts) return 'entrada'
  if (!draft.courts) return 'canchas'
  if (!draft.schedule) return 'horario'
  if (!draft.name && !draft.nameSkipped) return 'nombre'
  if (!draft.nightSeen) return 'noche'
  return 'cierre'
}

export function nextStep(step: LeadStep): LeadStep {
  const i = LEAD_STEPS.indexOf(step)
  return LEAD_STEPS[Math.min(i + 1, LEAD_STEPS.length - 1)] ?? 'cierre'
}

export function prevStep(step: LeadStep): LeadStep {
  const i = LEAD_STEPS.indexOf(step)
  return LEAD_STEPS[Math.max(i - 1, 0)] ?? 'entrada'
}

/** Tramo de la barra de avance (0 a 4) al que pertenece cada paso. */
export function stepSegment(step: LeadStep): number {
  switch (step) {
    case 'entrada':
    case 'mensajes':
      return 0
    case 'canchas':
      return 1
    case 'horario':
    case 'nombre':
      return 2
    case 'noche':
      return 3
    case 'cierre':
      return 4
  }
}
