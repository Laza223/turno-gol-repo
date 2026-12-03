import type { TicketLineInput } from './canteen.types'

// Puro (sin DB): armado del ticket de cantina. Lo re-exporta
// `canteen-sale.service.ts` y lo usa la demo de venta en memoria.

/** Junta líneas repetidas del mismo producto (tap-tap-tap en la UI = una línea x3). */
export function normalizeTicketLines(lines: TicketLineInput[]): TicketLineInput[] {
  const byProduct = new Map<string, number>()
  for (const line of lines) {
    byProduct.set(line.productId, (byProduct.get(line.productId) ?? 0) + line.qty)
  }
  return [...byProduct.entries()].map(([productId, qty]) => ({ productId, qty }))
}

/** Descripción legible del cash_flow: "Cantina: Agua x2, Cerveza". Tope 500 (boundedText del feed). */
export function ticketDescription(lines: Array<{ name: string; qty: number }>): string {
  const body = lines.map((l) => (l.qty === 1 ? l.name : `${l.name} x${l.qty}`)).join(', ')
  const full = `Cantina: ${body}`
  return full.length <= 500 ? full : `${full.slice(0, 499)}…`
}
