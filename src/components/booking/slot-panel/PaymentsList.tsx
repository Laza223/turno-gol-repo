'use client'

import { useState } from 'react'
import { XIcon } from '@phosphor-icons/react/ssr'
import { Button } from '@/components/ui/button'
import { Notice } from '@/components/ui/notice'
import { formatArs } from '@/lib/format'
import { METHOD_LABELS, type MethodKey } from '@/lib/payment-method'
import type { BookingConsumo } from '@/modules/canteen/canteen.types'
import type { BookingChargeEntry } from './actions'
import { chargeRowLabel } from './quick-charge'

/** Renglones a la vista: más empujaría el cobro fuera de la notebook del mostrador. */
const VISIBLE_ROWS = 2

type Row = {
  key: string
  text: string
  detail: string | null
  /** La × del renglón; sin esto el renglón no se puede tocar (la seña, un pago viejo). */
  remove?: { label: string; onClick: () => void }
}

/** "2 × Cerveza, Agua": lo que se anotó en una tanda, en una línea. */
function consumoItemsLabel(items: BookingConsumo['items']): string {
  return items.map((i) => (i.qty === 1 ? i.name : `${i.qty} × ${i.name}`)).join(', ')
}

/** Seña, pagos y cantina anotada, en el orden en que se muestran. */
function paymentRows(
  deposit: { amount: number; method: MethodKey | null } | null,
  charges: BookingChargeEntry[],
  consumos: BookingConsumo[],
  onVoid?: (entry: BookingChargeEntry) => void,
  onRemoveConsumo?: (tabId: string) => void,
): Row[] {
  const rows: Row[] = []
  if (deposit) {
    rows.push({
      key: 'sena',
      text: formatArs(deposit.amount),
      detail: ['Seña', deposit.method ? METHOD_LABELS[deposit.method] : null]
        .filter(Boolean)
        .join(' · '),
    })
  }
  for (const c of charges) {
    const tag = chargeRowLabel(c)
    const method = METHOD_LABELS[c.method]
    rows.push({
      key: c.id,
      text: formatArs(c.amount),
      detail: [method, tag].filter(Boolean).join(' · '),
      remove:
        onVoid && c.voidable
          ? {
              label: `Anular pago de ${formatArs(c.amount)} en ${method.toLowerCase()}`,
              onClick: () => onVoid(c),
            }
          : undefined,
    })
  }
  for (const c of consumos) {
    const items = consumoItemsLabel(c.items)
    rows.push({
      key: c.tabId,
      text: `Cantina ${formatArs(c.totalAmount)}`,
      detail: items,
      remove: onRemoveConsumo
        ? { label: `Quitar del turno: ${items}`, onClick: () => onRemoveConsumo(c.tabId) }
        : undefined,
    })
  }
  return rows
}

/**
 * La plata que ya entró al turno y la cantina anotada, en renglones chicos (Caja
 * Rápida): monto, medio, a qué corresponde ("Equipo 1", "2 jugadores") y una × para
 * deshacer ESE renglón. La × de un pago lo anula (con confirmación, la abre quien
 * llama); la de la cantina lo saca del turno. La seña va sin ×: la pagó el jugador.
 *
 * Si la lista no se pudo leer se avisa, pero cobrar sigue andando: lo que falta sale
 * del saldo del turno, no de esta lista.
 */
export function PaymentsList({
  deposit,
  charges,
  consumos,
  loading,
  failed,
  onRetry,
  onVoid,
  onRemoveConsumo,
  disabled,
}: {
  deposit: { amount: number; method: MethodKey | null } | null
  charges: BookingChargeEntry[]
  consumos: BookingConsumo[]
  loading: boolean
  failed: boolean
  onRetry: () => void
  /** Sin esto los pagos no tienen ×. */
  onVoid?: (entry: BookingChargeEntry) => void
  onRemoveConsumo?: (tabId: string) => void
  disabled: boolean
}) {
  const [expanded, setExpanded] = useState(false)

  const rows = paymentRows(deposit, charges, consumos, onVoid, onRemoveConsumo)

  if (failed) {
    return (
      <Notice
        tone="warning"
        role="status"
        action={
          <Button type="button" variant="link" onClick={onRetry} className="shrink-0">
            Reintentar
          </Button>
        }
      >
        No pudimos ver los pagos de este turno.
      </Notice>
    )
  }
  if (loading && rows.length === 0) return null
  if (rows.length === 0) return null

  const hidden = rows.length - VISIBLE_ROWS
  const shown = expanded || hidden <= 0 ? rows : rows.slice(0, VISIBLE_ROWS)

  return (
    <section aria-label="Pagos del turno">
      <ul className="flex flex-col divide-y divide-border rounded-xl border border-border">
        {shown.map((row) => (
          <li key={row.key} className="flex min-h-10 items-center justify-between gap-2 pl-3 pr-1">
            <span className="min-w-0 truncate text-sm tabular-nums">
              <span className="font-medium text-foreground">{row.text}</span>
              {row.detail && <span className="text-muted-foreground"> · {row.detail}</span>}
            </span>
            {row.remove && (
              // Solo ícono: círculo gris chico (10A), con su nombre para el lector.
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={row.remove.onClick}
                disabled={disabled}
                aria-label={row.remove.label}
                title={row.remove.label}
                className="h-8 w-8 shrink-0 md:h-8 md:w-8"
              >
                <XIcon aria-hidden className="h-4 w-4" />
              </Button>
            )}
          </li>
        ))}
      </ul>
      {hidden > 0 && (
        <Button
          type="button"
          variant="link"
          onClick={() => setExpanded((e) => !e)}
          className="mt-1 h-auto px-0 text-xs"
        >
          {expanded ? 'Ver menos' : `Ver los ${rows.length}`}
        </Button>
      )}
    </section>
  )
}
