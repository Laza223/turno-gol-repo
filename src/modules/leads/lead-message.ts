import { formatArs } from '@/lib/format'
import {
  leadDraftSchema,
  type LeadCourtBucket,
  type LeadCurrentSystem,
  type LeadDraft,
} from './lead.schema'

export const CURRENT_SYSTEM_LABELS: Record<LeadCurrentSystem, string> = {
  cuaderno: 'cuaderno / papel',
  excel_whatsapp: 'Excel / WhatsApp',
  otro_sistema: 'otro sistema',
}

export function courtsLabel(courts: LeadCourtBucket | undefined): string | null {
  if (!courts) return null
  if (courts === '8+') return 'más de 7 canchas'
  return courts === '1' ? '1 cancha' : `${courts} canchas`
}

/** Precio mensual en centavos para el bucket elegido, o null si es 8+ o falta dato. */
function monthlyPriceCentsForBucket(
  courts: LeadCourtBucket | undefined,
  prices: readonly number[],
): number | null {
  if (!courts || courts === '8+') return null
  return prices[Number(courts) - 1] ?? null
}

/**
 * Línea corta de precio para mostrar dentro del modal apenas toca cuántas canchas tiene.
 * Los importes salen siempre de `courtCountListPricesCents()`, nunca escritos a mano.
 */
export function priceSummaryLine(
  courts: LeadCourtBucket | undefined,
  prices: readonly number[],
): string | null {
  if (!courts) return null
  if (courts === '8+') return '30 días gratis · te pasamos cotización por WhatsApp.'
  const price = monthlyPriceCentsForBucket(courts, prices)
  if (!price) return null
  if (courts === '1') {
    return `30 días gratis · después ${formatArs(price)} por mes (precio final).`
  }
  return `30 días gratis · después ${formatArs(price)} por mes · por cancha, menos que un turno.`
}

/** Precio compacto para el texto que se escribe en WhatsApp ("$80.000"). */
function whatsappArs(cents: number): string {
  return formatArs(cents).replace(/\s+/g, '')
}

/**
 * Mensaje que queda escrito en el WhatsApp del dueño. Voz de él, en primera persona, sin nombrar
 * a nadie de TurnoGol ni usar frases prohibidas. Incluye canchas, cómo lleva los turnos hoy, si
 * vino de Instagram y la confirmación del precio que ya vio, para llegar caliente y sin fricción.
 */
export function buildLeadWhatsappMessage(
  draft: LeadDraft,
  prices: readonly number[],
  referralCode?: string | null,
): string {
  const parts: string[] = []
  const complexName = draft.complexName?.trim()
  parts.push(
    complexName ? `Hola, tengo el complejo ${complexName}.` : 'Hola, tengo un complejo de fútbol.',
  )

  const courts = courtsLabel(draft.courts)
  const system = draft.currentSystem ? CURRENT_SYSTEM_LABELS[draft.currentSystem] : null
  const verb = draft.courts === '1' ? 'Es' : 'Son'

  if (courts && system) {
    parts.push(`${verb} ${courts} y hoy llevo los turnos en ${system}.`)
  } else if (courts) {
    parts.push(`${verb} ${courts}.`)
  } else if (system) {
    parts.push(`Hoy llevo los turnos en ${system}.`)
  }

  if (draft.origin) {
    parts.push('Los vi en Instagram.')
  }

  const price = monthlyPriceCentsForBucket(draft.courts, prices)
  if (price) {
    parts.push(
      `Vi que después de los 30 días gratis sale ${whatsappArs(price)} por mes y quiero probarlo.`,
    )
  } else if (draft.courts === '8+') {
    parts.push(
      'Quiero probar TurnoGol los 30 días gratis y consultar el precio para más de 7 canchas.',
    )
  } else {
    parts.push('Quiero probar TurnoGol los 30 días gratis.')
  }

  parts.push('¿Qué datos les paso para que me lo armen?')

  if (referralCode) {
    parts.push(`Me recomendaron con el código ${referralCode}.`)
  }

  return parts.join(' ')
}

/** Mensaje para el encargado que se lo reenvía al dueño. */
export function buildOwnerShareMessage(url: string): string {
  return [
    'Mirá esto para las canchas. Se cargan los fijos, los pibes reservan solos desde un link y ves todo desde tu casa. Son 30 días gratis y te lo dejan armado ellos.',
    url,
  ].join('\n\n')
}

/** Si llegó de Instagram, según `?o=ig`. Da lo mismo en mayúsculas; cualquier otro valor se ignora. */
export function parseLeadOrigin(search: string): LeadDraft['origin'] {
  const word = new URLSearchParams(search).get('o')?.trim().toLowerCase()
  return leadDraftSchema.shape.origin.safeParse(word).data
}

/** Lee `?canchas=` de la dirección para preseleccionar en la landing o desde links compartidos. */
export function parseCourtBucket(raw: string | null | undefined): LeadCourtBucket | undefined {
  if (!raw) return undefined
  return leadDraftSchema.shape.courts.safeParse(raw.trim()).data
}
