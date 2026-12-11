import { formatYearMonthEs } from '@/lib/month-bounds'
import type { SettlementVoidScope } from '@/modules/settlements/settlement.types'

export type UndoSettlementCopy = {
  title: string
  description: string
  consequences: string[]
  confirmLabel: string
}

/** Cuántos turnos vuelven a quedar sin saldar y cuántos de esos faltan jugar. */
function releasedLine(released: number, upcoming: number): string {
  if (released === 0) return 'Ahora no cambia ningún turno agendado.'
  if (released === 1) {
    return upcoming === 1
      ? 'Vuelve a quedar sin saldar 1 turno, que todavía no se jugó.'
      : 'Vuelve a quedar sin saldar 1 turno.'
  }
  if (upcoming === released) {
    return `Vuelven a quedar sin saldar ${released} turnos que todavía no se jugaron.`
  }
  const base = `Vuelven a quedar sin saldar ${released} turnos.`
  if (upcoming === 0) return base
  return upcoming === 1
    ? `${base} De esos, 1 todavía no se jugó.`
    : `${base} De esos, ${upcoming} todavía no se jugaron.`
}

/** Qué pasa con los turnos del saldado: los que se sueltan y los ya cerrados. */
function turnLines(scope: SettlementVoidScope): string[] {
  const lines = [releasedLine(scope.releasedCount, scope.upcomingCount)]
  if (scope.linkedCount > scope.releasedCount) {
    lines.push('Los ausentes y los cancelados dejan de figurar como saldados.')
  }
  return lines
}

/** Un turno suelto o varios marcados juntos (por ejemplo, un evento de varias fechas). */
function bookingsCopy(scope: SettlementVoidScope): UndoSettlementCopy {
  const { linkedCount, releasedCount } = scope
  if (linkedCount <= 1) {
    return {
      title: 'Deshacer saldado',
      // Sin turnos para soltar es un ausente o un cancelado.
      description:
        releasedCount === 0
          ? 'Este turno deja de figurar como saldado.'
          : 'Solo este turno vuelve a quedar sin saldar.',
      consequences: [],
      confirmLabel: 'Deshacer saldado',
    }
  }
  return {
    title: 'Deshacer saldado de varios turnos',
    description: `Se marcaron ${linkedCount} turnos juntos. No se puede deshacer uno solo.`,
    consequences: turnLines(scope),
    confirmLabel:
      releasedCount === 0
        ? 'Deshacer saldado'
        : releasedCount === 1
          ? 'Deshacer 1 turno'
          : `Deshacer ${releasedCount} turnos`,
  }
}

function monthlyCopy(scope: SettlementVoidScope): UndoSettlementCopy {
  // El mes sale del acuerdo y no de la fecha del turno: reprogramar lo puede pasar
  // a otro mes sin soltarlo.
  const month = scope.periodStart
    ? formatYearMonthEs(scope.periodStart.slice(0, 7)).toLowerCase()
    : 'el mes'
  return {
    title: 'Deshacer el mes completo',
    description: `Se deshace todo ${month} de este turno fijo. No se puede deshacer una sola fecha.`,
    consequences: turnLines(scope),
    confirmLabel: 'Deshacer todo el mes',
  }
}

function packCopy(scope: SettlementVoidScope): UndoSettlementCopy {
  const total = scope.creditsTotal ?? scope.linkedCount
  const consequences = turnLines(scope)
  // Turnos comprados que todavía no tienen fecha: se pierden con el pack aunque no
  // aparezcan en ninguna pantalla.
  const unused = total - scope.linkedCount
  if (unused === 1) {
    consequences.push('El turno del pack que todavía no tiene fecha tampoco queda saldado.')
  } else if (unused > 1) {
    consequences.push(
      `Los ${unused} turnos del pack que todavía no tienen fecha tampoco quedan saldados.`,
    )
  }
  return {
    title: 'Deshacer el pack completo',
    description:
      total === 1
        ? 'Se deshace el pack de 1 turno de este turno fijo.'
        : `Se deshace todo el pack de ${total} turnos de este turno fijo. No se puede deshacer una sola fecha.`,
    consequences,
    confirmLabel: 'Deshacer todo el pack',
  }
}

/**
 * El texto de "Deshacer saldado" según lo que la anulación se lleva de verdad:
 * `voidSettlement` anula el saldado entero, nunca un turno suelto de un grupo.
 */
export function undoSettlementCopy(scope: SettlementVoidScope): UndoSettlementCopy {
  if (scope.kind === 'monthly') return monthlyCopy(scope)
  if (scope.kind === 'pack') return packCopy(scope)
  return bookingsCopy(scope)
}
