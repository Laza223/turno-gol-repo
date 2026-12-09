'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ArrowRightIcon, CheckIcon, EnvelopeIcon } from '@phosphor-icons/react/ssr'
import { WhatsappIcon } from '@/components/icons/WhatsappIcon'
import { Button, buttonVariants } from '@/components/ui/button'
import { ListCard, ListRow } from '@/components/ui/list-row'
import { Pager } from '@/components/ui/pager'
import { formatArs, relativeTimeEs } from '@/lib/format'
import { buildWhatsappUrl } from '@/lib/whatsapp'
import { bookingCode } from '@/lib/booking-code'
import type { PendingRefundRow } from '@/modules/payments/refund.service'
import { mediumDateLabel } from '../caja-lib'
import { MarkRefundSettledDialog, type MarkRefundSettledAction } from './MarkRefundSettledDialog'

/** Por dónde entró la seña. Dice si MercadoPago todavía puede resolverla solo. */
const ORIGIN_TAG: Record<string, string> = {
  mercadopago: 'Mercado Pago',
  cash: 'Efectivo',
  transfer: 'Transferencia',
  other: 'Otro medio',
}

/**
 * Devoluciones por página. La sección va arriba de las deudas: con más filas
 * que esto empujaría la tabla de deudas y el diario del día fuera de la vista.
 * Vienen de la más vieja a la más nueva, así que la página 1 es la cola por
 * donde se empieza.
 */
const PAGE_SIZE = 5

/** Media fila: si la palabra no entra, el botón crece a dos renglones en vez de salirse. */
const TWO_LINES = 'h-auto min-h-12 whitespace-normal leading-tight md:h-auto md:min-h-10'

/** "del lun 14 de septiembre a las 21:00", o nada si el turno no trae fecha. */
function turnoDetalle(row: PendingRefundRow): string {
  return row.date && row.timeStart
    ? ` del ${mediumDateLabel(row.date.slice(0, 10))} a las ${row.timeStart.slice(0, 5)}`
    : ''
}

/**
 * Aviso al jugador de que la devolución está en camino. Es la mitad del
 * circuito que le falta al complejo: el jugador ya tiene un botón para
 * reclamar, y esto es el botón para responderle sin buscar el teléfono a mano.
 */
function whatsappUrl(row: PendingRefundRow): string | null {
  const codigo = row.bookingId ? ` (${bookingCode(row.bookingId)})` : ''
  const msg =
    `Hola${row.debtorName !== 'Sin nombre' ? ` ${row.debtorName}` : ''}, te escribimos por la ` +
    `devolución de la seña de ${formatArs(row.amountCents)} del turno${turnoDetalle(row)}${codigo}.`
  return buildWhatsappUrl(row.contactPhone, msg)
}

/** El mismo aviso, por el canal que queda cuando no hay número marcable. */
function mailtoUrl(row: PendingRefundRow): string {
  const codigo = row.bookingId ? ` (${bookingCode(row.bookingId)})` : ''
  const asunto = `Devolución de tu seña${codigo}`
  const cuerpo =
    `Hola${row.debtorName !== 'Sin nombre' ? ` ${row.debtorName}` : ''}, te escribimos por la ` +
    `devolución de la seña de ${formatArs(row.amountCents)} del turno${turnoDetalle(row)}${codigo}.`
  return `mailto:${row.contactEmail}?subject=${encodeURIComponent(asunto)}&body=${encodeURIComponent(cuerpo)}`
}

/**
 * Lo que el complejo tiene que devolver. **Con cero filas no se dibuja nada.**
 *
 * Antes ocupaba el lugar de honor de Cuentas con una tarjeta en $ 0 y un
 * párrafo explicando qué iba a aparecer ahí algún día. Una devolución pendiente
 * es rara (una cancelación con seña cobrada dentro del plazo), y en un complejo
 * que no cobra seña por MercadoPago directamente no puede existir: el bloque
 * vacío era permanente para la mayoría. Con una sola regla —sin filas, no hay
 * sección— se resuelven los dos casos sin leer la configuración del complejo.
 *
 * Cuando SÍ hay algo, es plata que sale y es urgente: por eso la página lo pone
 * primero, arriba de las deudas.
 */
export function PendingRefundsList({
  rows,
  action,
}: {
  rows: PendingRefundRow[]
  /** Ver el comentario homólogo en MarkRefundSettledDialog. */
  action: MarkRefundSettledAction
}) {
  const [settling, setSettling] = useState<PendingRefundRow | null>(null)
  // Instante fijo por render (mismo criterio que CuentasPending).
  const [nowMs] = useState(() => Date.now())
  const [page, setPage] = useState(0)

  if (rows.length === 0) return null

  const total = rows.reduce((s, r) => s + r.amountCents, 0)
  // Marcar la última devolución de la última página la deja vacía: el clamp
  // muestra la anterior.
  const lastPage = Math.max(Math.ceil(rows.length / PAGE_SIZE) - 1, 0)
  const current = Math.min(page, lastPage)
  const pageRows = rows.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE)

  return (
    <div className="space-y-3">
      {/* Rojo porque es plata que SALE (MASTER §2.5), lo opuesto de "Sin cobrar",
          que es plata pendiente de ENTRAR. */}
      <ListCard
        title="Tenés que devolver"
        meta={`${formatArs(total)} · ${rows.length} ${rows.length === 1 ? 'seña' : 'señas'}`}
      >
        {pageRows.map((row) => {
          const wa = whatsappUrl(row)
          const where =
            row.courtName && row.date
              ? `${row.courtName} · ${mediumDateLabel(row.date.slice(0, 10))} ${row.timeStart?.slice(0, 5) ?? ''}`.trim()
              : null
          return (
            <ListRow
              key={row.refundPaymentId}
              title={row.debtorName}
              subtitle={where}
              amount={{ text: formatArs(row.amountCents), tone: 'destructive' }}
              status={{ text: 'Seña a devolver', tone: 'destructive' }}
              below={
                <>
                  {/* La antigüedad nunca se trunca (H088): va en su propio renglón. */}
                  <span className="block text-xs text-muted-foreground">
                    {ORIGIN_TAG[row.method] ?? row.method} ·{' '}
                    {relativeTimeEs(new Date(row.since).toISOString(), nowMs)}
                  </span>
                  {row.bookingId && (
                    <Link
                      href={`/reservas/${row.bookingId}`}
                      className={buttonVariants({ variant: 'link', className: 'text-xs' })}
                    >
                      Ver el turno
                      <ArrowRightIcon aria-hidden />
                    </Link>
                  )}
                </>
              }
              actions={
                // Los botones en su renglón (rediseño de botones 2026-12-02): en el teléfono uno
                // arriba del otro, porque "Avisarle por WhatsApp" a media fila se partía en tres
                // renglones; mitad y mitad desde 640 px y en fila a la derecha en la compu.
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:contents">
                  {/* Sin teléfono no se ofrece el link: un wa.me armado con un número que no
                      existe hace perder el tiempo dos veces. Sin teléfono queda el email, que es
                      NOT NULL para cualquier jugador con cuenta. */}
                  {wa ? (
                    <a
                      href={wa}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={buttonVariants({ variant: 'whatsapp', className: TWO_LINES })}
                    >
                      <WhatsappIcon />
                      Avisarle por WhatsApp
                    </a>
                  ) : row.contactEmail ? (
                    <a
                      href={mailtoUrl(row)}
                      className={buttonVariants({ variant: 'outline', className: TWO_LINES })}
                    >
                      <EnvelopeIcon aria-hidden />
                      Avisarle por email
                    </a>
                  ) : null}
                  {/* Solo abre la confirmación: en contorno. */}
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setSettling(row)}
                    // H105: el nombre accesible dice a quién y cuánto.
                    aria-label={`Ya devolví ${formatArs(row.amountCents)} a ${row.debtorName}`}
                    className="sm:col-start-2 lg:col-start-auto"
                  >
                    <CheckIcon aria-hidden />
                    Ya devolví
                  </Button>
                </div>
              }
            />
          )
        })}
      </ListCard>

      <Pager
        label="Paginación de devoluciones"
        page={current}
        total={rows.length}
        pageSize={PAGE_SIZE}
        onPageChange={setPage}
      />

      <p className="text-xs text-muted-foreground">
        Podés devolver por MercadoPago, transferencia o efectivo. Acá solo queda registrado que ya
        lo hiciste. Si devolvés desde el panel de MercadoPago, la fila desaparece sola cuando
        MercadoPago nos avisa.
      </p>

      <MarkRefundSettledDialog row={settling} onClose={() => setSettling(null)} action={action} />
    </div>
  )
}
