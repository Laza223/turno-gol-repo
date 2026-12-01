/**
 * Motivo del bloqueo manual: lista CERRADA (decisión del dueño, 2026-12-01,
 * migr. 123). Sin texto libre sobre personas (Ley 25.326, veto de CLAUDE.md), y
 * además la persona bloqueada lee el motivo en el checkout. Agregar uno es
 * aditivo (ALTER TYPE ... ADD VALUE + esta lista + el label); texto libre no se
 * concede. El orden es el de presentación.
 */
export const BAN_REASONS = [
  'no_show',
  'late_cancel',
  'unpaid',
  'misconduct',
  'property_damage',
  'other',
] as const

export type BanReason = (typeof BAN_REASONS)[number]

export const BAN_REASON_LABELS: Record<BanReason, string> = {
  no_show: 'Faltó sin avisar',
  late_cancel: 'Canceló a último momento',
  unpaid: 'Quedó sin pagar',
  misconduct: 'Problemas de conducta',
  property_damage: 'Rompió algo del complejo',
  other: 'Otro motivo',
}
