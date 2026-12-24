import type { SuspensionReason } from '@/modules/rival/suspension.types'

export const SUSPENSION_REASON_LABELS: Record<SuspensionReason, string> = {
  aggression: 'Agresión o amenaza',
  no_show: 'Se sumó y no fue',
  offensive: 'Apodo, foto o nombre que ofende',
  whatsapp_spam: 'Molesta por WhatsApp',
  underage: 'Parece menor de 18',
  foreign_booking: 'Usó un turno que no era suyo',
}
