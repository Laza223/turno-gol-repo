import type { EmailContent } from './index'
import { renderRivalMail } from './rival-layout'

export type RivalSearchMailData = {
  tenantName: string
  dateLabel: string
  url: string
}

/** "Se busca": al que publicó, con el primer postulado de su aviso. Sin nombres ni teléfonos. */
export function renderRivalSearchApplied(data: RivalSearchMailData): EmailContent {
  return renderRivalMail({
    subject: `Se postularon a tu aviso de ${data.tenantName}`,
    title: 'Ya hay alguien para tu partido',
    lines: [
      'Entrá al partido y elegí a quién aceptás.',
      'Si se postulan más, los ves ahí mismo. No te mandamos otro mail por este aviso.',
    ],
    tenantName: data.tenantName,
    dateLabel: data.dateLabel,
    cta: 'Ver postulados',
    url: data.url,
  })
}

/** "Se busca": al aceptado. El WhatsApp de quien publicó se ve en el aviso, nunca en el mail. */
export function renderRivalSearchAccepted(data: RivalSearchMailData): EmailContent {
  return renderRivalMail({
    subject: `Te aceptaron en el partido de ${data.tenantName}`,
    title: 'Estás adentro',
    lines: [
      'Abrí el aviso para escribirle por WhatsApp a quien armó el partido.',
      'El número se ve hasta la hora del partido.',
    ],
    tenantName: data.tenantName,
    dateLabel: data.dateLabel,
    cta: 'Abrir el aviso',
    url: data.url,
  })
}
