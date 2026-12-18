import { LEAD_STEPS, type LeadDraft, type LeadStep, type StoryStep } from './lead.schema'

const AFTER_FIXED: StoryStep[] = ['nico', 'rival', 'casa', 'dudas']

/**
 * Primer paso con algo pendiente: de ahí retoma quien vuelve con un borrador.
 * Sin nada hecho se arranca por el mensaje de las 21:30, no por la mitad.
 */
export function firstIncompleteStep(draft: LeadDraft): LeadStep {
  const seen = new Set(draft.seen ?? [])
  if (!draft.courts) return seen.has('perder') ? 'canchas' : 'perder'
  if (!draft.schedule) return 'horario'
  if (!draft.fixed) return 'fijo'
  return AFTER_FIXED.find((step) => !seen.has(step)) ?? 'cierre'
}

export function nextStep(step: LeadStep): LeadStep {
  const i = LEAD_STEPS.indexOf(step)
  return LEAD_STEPS[Math.min(i + 1, LEAD_STEPS.length - 1)] ?? 'cierre'
}

export function prevStep(step: LeadStep): LeadStep {
  const i = LEAD_STEPS.indexOf(step)
  return LEAD_STEPS[Math.max(i - 1, 0)] ?? 'perder'
}

/** Tramo de la barra de avance (0 a 4) al que pertenece cada paso. */
export function stepSegment(step: LeadStep): number {
  switch (step) {
    case 'perder':
      return 0
    case 'canchas':
    case 'horario':
    case 'fijo':
      return 1
    case 'nico':
      return 2
    case 'rival':
    case 'casa':
      return 3
    case 'dudas':
    case 'cierre':
      return 4
  }
}

/** Marca una escena de historia como vista, sin repetirla. */
export function markSeen(draft: LeadDraft, step: StoryStep): StoryStep[] {
  const seen = draft.seen ?? []
  return seen.includes(step) ? seen : [...seen, step]
}
