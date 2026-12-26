// Acá y no en el módulo: lo usa `BookingCard`, y un componente reusable no importa el dominio.
import type { MatchCallNeed } from '@/modules/match-calls/match-call.types'

/** La marca del turno en la Grilla. `short` es para la columna angosta del celular. */
export function badgeLabel({ kind, playersWanted }: MatchCallNeed): {
  short: string
  long: string
} {
  if (kind === 'rival') return { short: 'Rival', long: 'Busca rival' }
  if (kind === 'goalkeeper') return { short: 'Arquero', long: 'Falta arquero' }
  const n = playersWanted ?? 1
  return { short: `Faltan ${n}`, long: n === 1 ? 'Falta 1' : `Faltan ${n}` }
}
