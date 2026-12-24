// Suspensión en RIVAL (migr. 146). El motivo es un enum cerrado: nunca texto libre.
export const SUSPENSION_REASONS = [
  'aggression',
  'no_show',
  'offensive',
  'whatsapp_spam',
  'underage',
  'foreign_booking',
] as const
export type SuspensionReason = (typeof SUSPENSION_REASONS)[number]

/** Días, o `null` = hasta que se levante. */
export type SuspensionDays = 7 | 30 | null

export type Suspension = {
  reason: SuspensionReason
  /** `null` = hasta que se levante. */
  endsAt: Date | null
}
