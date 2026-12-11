import { balanceFrom, collectedFrom } from './totals'
import type { CashFlowCategory, DaySummary } from './cashflow.types'

// Puro (sin DB): arma el `DaySummary` a partir de las filas agregadas del día
// (`SUM(amount)` por type/category/method). Lo usa `getDaySummary` y la demo de
// venta en memoria. Ojo: `byMethod` es NETO (suma `balance`) y
// `collectedByMethod` excluye egresos (suma `collected`); ver `.claude/rules/caja.md`.

export type DaySummaryRow = {
  type: string
  category: string
  method: string
  total: number
}

export function summarizeDayRows(date: string, rows: Iterable<DaySummaryRow>): DaySummary {
  let totalIncome = 0
  let totalAdjustments = 0
  let totalExpense = 0
  const byCategory: Partial<Record<CashFlowCategory, number>> = {}
  const byMethod: Partial<Record<'cash' | 'transfer' | 'mercadopago' | 'other', number>> = {}
  const collectedByMethod: Partial<Record<'cash' | 'transfer' | 'mercadopago' | 'other', number>> =
    {}

  for (const row of rows) {
    const total = row.total ?? 0
    if (row.type === 'income') totalIncome += total
    else if (row.type === 'adjustment') totalAdjustments += total
    else if (row.type === 'expense') totalExpense += total

    const cat = row.category as CashFlowCategory
    byCategory[cat] = (byCategory[cat] ?? 0) + total

    // byMethod es neto: el admin lo usa para arqueo (cuánto quedó en efectivo /
    // MP / transferencia), así que un gasto resta de su método.
    const signed = row.type === 'expense' ? -total : total
    const meth = row.method as 'cash' | 'transfer' | 'mercadopago' | 'other'
    byMethod[meth] = (byMethod[meth] ?? 0) + signed

    // collectedByMethod contesta OTRA pregunta: "de lo que entró hoy, ¿cuánto
    // por cada medio?". Excluye los egresos, así que sus partes suman
    // exactamente `collected` — que es lo que permite mostrarlo DENTRO de la
    // card "Cobrado hoy" sin que los números se contradigan con el total de
    // arriba. El neto de `byMethod` no puede: ahí las partes suman `balance`.
    if (row.type !== 'expense') {
      collectedByMethod[meth] = (collectedByMethod[meth] ?? 0) + total
    }
  }

  return {
    date,
    totalIncome,
    totalAdjustments,
    totalExpense,
    // B14: las dos cuentas salen de `totals.ts`, no se escriben acá. Ver el
    // comentario del campo `collected` en cashflow.types.ts.
    collected: collectedFrom({ totalIncome, totalAdjustments }),
    balance: balanceFrom({ totalIncome, totalAdjustments, totalExpense }),
    byCategory,
    byMethod,
    collectedByMethod,
  }
}
