import { ReceiptIcon } from '@phosphor-icons/react/ssr'
import { formatArs } from '@/lib/format'
import { ListCard, ListRow } from '@/components/ui/list-row'
import type { StatusTone } from '@/lib/status-tone'
import { EmptyState } from '@/components/ui/empty-state'
import type { InvoiceEntry } from '@/modules/billing/billing.types'

type Props = {
  invoices: InvoiceEntry[]
}

// Exportado: el resumen del disclosure "Pagos del plan" (page.tsx) reusa la
// misma etiqueta para el último cobro en vez de duplicar el mapeo.
export const STATUS_LABELS: Record<InvoiceEntry['status'], string> = {
  pending: 'Pendiente',
  in_process: 'En proceso',
  approved: 'Aprobado',
  rejected: 'Rechazado',
  refunded: 'Devuelto',
  cancelled: 'Cancelado',
  charged_back: 'Contracargo',
}

/**
 * El estado del cobro va como franja + palabra en el renglón (tarjetas y listas, 2026-12-05):
 * es plata, y se lee sin depender del color. `refunded` y `cancelled` van en gris
 * (`TONE_TEXT.neutral`) sobre el blanco de la tarjeta: la pastilla vieja ponía ese gris sobre
 * `bg-muted` y daba 4.21:1.
 */
const STATUS_TONES: Record<InvoiceEntry['status'], StatusTone> = {
  approved: 'success',
  pending: 'warning',
  in_process: 'warning',
  rejected: 'destructive',
  refunded: 'neutral',
  cancelled: 'neutral',
  charged_back: 'destructive',
}

function formatDate(d: Date | null): string {
  if (!d) return '-'
  return d.toLocaleDateString('es-AR', { day: 'numeric', month: 'long', year: 'numeric' })
}

/**
 * docs/producto/plan-y-suscripcion.md (`GET /api/billing/invoices`): historial de cobros de la
 * suscripción SaaS. `invoices` viene de `listInvoices` — leído en vivo de
 * MercadoPago, no hay tabla local (ver el comentario de `InvoiceEntry`), así
 * que no incluye pagos de upgrade (proraeo): esos cuelgan de otra referencia.
 * Server Component puro (la page ya resuelve `invoices` server-side) — sin
 * `'use client'` porque no hay ninguna interacción, solo listar.
 */
export function InvoiceHistorySection({ invoices }: Props) {
  return (
    <ListCard
      title={
        <span className="flex items-center gap-2">
          <ReceiptIcon className="h-5 w-5 text-emerald-600 dark:text-emerald-400" aria-hidden />
          Historial de pagos
        </span>
      }
      toolbar={
        /* Aclarado a pedido de la verificación adversarial (2026-08-27): sin
           esto, un cambio de plan pagado (upgrade con proraeo) no aparece acá
           — usa otra referencia de MercadoPago, ver InvoiceEntry — y se podía
           leer como un error del sistema en vez de una omisión a propósito. */
        <p className="text-xs text-muted-foreground">
          Los cobros de tu cuota. Sumar o sacar canchas nunca genera un cobro aparte. Sumar el
          Asistente a un pago anual sí: se paga una vez por los meses que faltan.
        </p>
      }
      bare={invoices.length === 0}
    >
      {invoices.length === 0 ? (
        <EmptyState icon={ReceiptIcon} title="Todavía no hay pagos registrados" />
      ) : (
        invoices.map((invoice) => (
          <ListRow
            key={invoice.mpPaymentId}
            title={formatDate(invoice.date)}
            subtitle={
              invoice.kind === 'plus_prorate' ? (
                <span className="block whitespace-normal">
                  Asistente de WhatsApp · meses restantes del pago anual
                </span>
              ) : undefined
            }
            amount={{ text: formatArs(invoice.amount) }}
            status={{ text: STATUS_LABELS[invoice.status], tone: STATUS_TONES[invoice.status] }}
          />
        ))
      )}
    </ListCard>
  )
}
