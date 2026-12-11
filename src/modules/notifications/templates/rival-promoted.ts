import type { EmailContent } from './index'
import { renderRivalMail } from './rival-layout'

export type RivalPromotedData = {
  tenantName: string
  dateLabel: string
  url: string
}

/**
 * RIVAL Fase 1: al suplente que sube del banco a titular (decisión 2026-12-11, enmienda de "poco
 * mail"). Sin precios ni nombres de otras personas.
 */
export function renderRivalPromoted(data: RivalPromotedData): EmailContent {
  return renderRivalMail({
    subject: `Entraste al partido en ${data.tenantName}`,
    title: 'Subiste del banco. Jugás.',
    lines: [
      'Alguien se bajó y te tocó el lugar. Ya estás en la cancha.',
      'Si al final no podés ir, bajate desde el partido así sube el que sigue.',
    ],
    tenantName: data.tenantName,
    dateLabel: data.dateLabel,
    cta: 'Ver el partido',
    url: data.url,
  })
}
