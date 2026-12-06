'use client'

import { useState, type ReactNode } from 'react'
import Link from 'next/link'
import {
  CalendarXIcon,
  CheckIcon,
  MoneyIcon,
  ReceiptIcon,
  SoccerBallIcon,
} from '@phosphor-icons/react/ssr'
import { Button, buttonVariants } from '@/components/ui/button'
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { EmptyState } from '@/components/ui/empty-state'
import { LIST_CARD, LIST_ROW_PAD, ListCard, ListRow, rowStripe } from '@/components/ui/list-row'
import { MetaLine } from '@/components/ui/meta-line'
import { chargeSplit } from '@/components/booking/slot-panel/charge-copy'
import { bookingBadgeVisual } from '@/lib/booking/slot-visual'
import { rowDisplayName } from '@/lib/dashboard/day-bookings'
import {
  startLabel,
  type BoardBooking,
  type CourtBoard as CourtBoardData,
  type CourtTile,
} from '@/lib/dashboard/today-board'
import { formatArs, relativeTimeEs } from '@/lib/format'
import { TONE_TEXT, type StatusTone } from '@/lib/status-tone'
import { cn } from '@/lib/utils'

/**
 * "Cobrar" del tablero (rediseño de botones 2026-12-03): sigue en rojo porque avisa que falta
 * cobrar, en píldora y con el ícono en un círculo blanco. Solo abre el cobro.
 */
const RED_DISC =
  'pl-1.5 md:pl-1 [&>svg]:size-9 [&>svg]:rounded-full [&>svg]:bg-white [&>svg]:p-2 [&>svg]:text-destructive md:[&>svg]:size-8 md:[&>svg]:p-[7px]'

export type QueueCourt = {
  id: string
  name: string
  status: 'online' | 'offline'
  /** Jugadores que entran (`format × 2`): sin esto no se cuenta "Pagaron 4 de 10". */
  capacity?: number
}

/** Un turno de un día anterior, con el día ya escrito para la pantalla ("ayer", "lun 22 de septiembre"). */
export type EarlierBooking = BoardBooking & { dayLabel: string }

/**
 * "Turnos de hoy": una fila por cancha, con UN turno cada una (pedido del
 * dueño, 2026-09-25; eligió este diseño entre variantes el mismo día). Es una
 * pantalla de acción: lo que hay que hacer ahora se ve solo.
 *
 * - **Cobrar ahora** — el turno terminó y no se cobró: la fila en rojo, con
 *   "Cobrar $X" y el punto que late. Es plata que se va con el grupo que está saliendo.
 * - **Se juega** — cuánto falta, lo que falta cobrar o "Pagado", y el reloj en verde.
 * - **Próximo** — cuándo empieza y a nombre de quién.
 *
 * Qué turno muestra cada cancha lo decide `buildCourtBoard` (función pura, con
 * su test). Cada fila es UN botón que abre el modal de cobro.
 */
export function CourtBoard({
  board,
  courts,
  nowMs,
  dayIsClosed,
  canManageCourts,
  onOpenBooking,
  onChargeMany,
}: {
  board: CourtBoardData
  courts: QueueCourt[]
  nowMs: number
  /** El día no tiene horarios (feriado, o el día marcado cerrado). */
  dayIsClosed: boolean
  /** Solo el dueño puede activar canchas: al Encargado no se le ofrece un link que rebota. */
  canManageCourts: boolean
  onOpenBooking: (bookingId: string) => void
  /** "Cobrar los N": con 2 o más turnos en rojo el total pasa a ser este botón. */
  onChargeMany?: () => void
}) {
  const courtOf = courtLookup(courts)
  const late = board.lateCount > 0
  const anyStarted = board.queue.anyStarted

  return (
    <section aria-labelledby="turnos-titulo" className={cn(LIST_CARD, '@container/board')}>
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-border px-4 py-3 lg:px-5">
        <h2 id="turnos-titulo" className="text-base font-semibold text-foreground">
          Turnos de hoy
        </h2>
        {late && onChargeMany && board.lateCount >= 2 ? (
          <Button
            type="button"
            variant="destructive-solid"
            onClick={onChargeMany}
            aria-haspopup="dialog"
            className={cn(RED_DISC, 'tabular-nums')}
          >
            <MoneyIcon aria-hidden />
            Cobrar los {board.lateCount} · {formatArs(board.lateCents)}
          </Button>
        ) : late ? (
          <p className={cn('text-sm font-semibold tabular-nums', TONE_TEXT.destructive)}>
            {board.lateCount === 1 ? '1 sin cobrar' : `${board.lateCount} sin cobrar`} ·{' '}
            {formatArs(board.lateCents)}
          </p>
        ) : anyStarted && board.queue.now.length === 0 ? (
          <p
            className={cn(
              'inline-flex items-center gap-1.5 text-sm font-medium',
              TONE_TEXT.success,
            )}
          >
            <CheckIcon aria-hidden className="h-4 w-4" />
            Todo cobrado
          </p>
        ) : null}
      </header>

      {dayIsClosed && board.queue.now.length === 0 ? (
        <EmptyState
          icon={CalendarXIcon}
          title="Hoy el complejo está cerrado."
          description="No hay horarios cargados para este día."
          className="rounded-t-none border-0 py-5 lg:py-10"
        />
      ) : board.tiles.length === 0 ? (
        <EmptyState
          icon={SoccerBallIcon}
          title="No hay ninguna cancha en servicio."
          description={
            canManageCourts
              ? 'Mientras estén todas pausadas no se puede reservar nada.'
              : 'Mientras estén todas pausadas no se puede reservar nada. Pedile al dueño que active una.'
          }
          action={
            canManageCourts ? (
              <Link href="/canchas" className={buttonVariants({ variant: 'link' })}>
                Ir a Canchas
              </Link>
            ) : undefined
          }
          className="rounded-t-none border-0 py-5 lg:py-10"
        />
      ) : (
        // Una fila por cancha separada por una línea (el `-mb-px` esconde la última, que el borde
        // de la tarjeta ya cierra); con ancho, de a dos columnas.
        <ul className="-mb-px grid grid-cols-1 @min-[40rem]/board:grid-cols-2">
          {board.tiles.map((tile) => (
            <CourtRow
              key={tile.courtId}
              tile={tile}
              court={courtOf(tile.courtId)}
              nowMs={nowMs}
              onOpenBooking={onOpenBooking}
            />
          ))}
        </ul>
      )}
    </section>
  )
}

/**
 * Una fila por cancha: la cancha, el turno, la plata y abajo el reloj del turno
 * (se llena en verde mientras se juega; rojo y lleno si terminó sin cobrarse). La franja de la
 * izquierda dice el estado (roja = falta cobrar, verde = pagado), sobre blanco. "Cobrar $X" baja
 * de renglón cuando no entra al lado del nombre (360 px con un monto enorme, o la notebook del
 * mostrador con Vender al lado): el nombre nunca queda aplastado.
 */
const ROW_CELL = 'min-w-0 border-b border-border @min-[40rem]/board:odd:border-r'

function CourtRow({
  tile,
  court,
  nowMs,
  onOpenBooking,
}: {
  tile: CourtTile
  court: QueueCourt | undefined
  nowMs: number
  onOpenBooking: (bookingId: string) => void
}) {
  const courtName = court?.name ?? 'Cancha'
  const focus = tile.focus

  if (!focus) {
    return (
      <li className={cn(ROW_CELL, rowStripe())}>
        <div className={cn('flex min-h-14 items-center gap-3', LIST_ROW_PAD)}>
          <span className="w-20 shrink-0 truncate text-sm font-semibold text-muted-foreground">
            {courtName}
          </span>
          <p className="text-sm text-muted-foreground">Sin más turnos hoy</p>
        </div>
      </li>
    )
  }

  const { booking, kind } = focus
  const due = kind === 'due'
  const pending = booking.pending ?? 0
  const note = chargeSplit(booking, court?.capacity).note
  const more =
    tile.moreDue > 0
      ? tile.moreDue === 1
        ? '+1 más por cobrar'
        : `+${tile.moreDue} más por cobrar`
      : null

  let when: string
  let badge: string | null = null
  let pay: ReactNode = null
  if (due) {
    when = `Terminó ${relativeTimeEs(new Date(booking.endsAtMs).toISOString(), nowMs)}`
    pay = <ChargeNowButton cents={pending} />
  } else if (kind === 'live') {
    const minutes = Math.ceil((booking.endsAtMs - nowMs) / 60_000)
    when = minutes <= 60 ? `Termina en ${minutes} min` : `Termina a las ${booking.timeEnd}`
    if (pending > 0) pay = <Amount cents={pending} />
  } else {
    const relative = startLabel(booking, nowMs)
    when = relative ? `Empieza ${relative}` : `Empieza a las ${booking.timeStart}`
    const visual = bookingBadgeVisual({
      status: booking.status,
      type: booking.type,
      depositStatus: booking.depositStatus ?? 'not_required',
    })
    if (visual.key !== 'confirmed') badge = visual.label
  }
  // Pagado entero (pedido del dueño, 2026-09-25): la fila en verde, igual que el
  // rojo de lo que hay que cobrar. Un torneo no se cobra por turno: sin color.
  // Dado por perdido (2026-11-07): sin saldo pero NO pagado — tono neutro, nunca el verde.
  const lost = !due && pending === 0 && (booking.writtenOff ?? 0) > 0
  // Saldado (pack, mes o "ya estaba saldado") es verde; un mes sin saldar todavía no es "Pagado"
  // aunque su precio sea $ 0.
  const settled = !due && !lost && Boolean(booking.settlementId)
  const monthlyPending =
    !settled && booking.abonadoBillingMode === 'monthly' && booking.priceSnapshot === 0
  const paid =
    settled || (!due && !lost && !monthlyPending && pending === 0 && booking.type !== 'tournament')
  if (lost)
    pay = (
      <span className={cn('text-sm font-semibold', TONE_TEXT.neutral)}>
        No pagó {formatArs(booking.writtenOff ?? 0)}
      </span>
    )
  if (paid) {
    pay = (
      <span className={cn('text-sm font-semibold', TONE_TEXT.success)}>
        {settled ? 'Saldado' : 'Pagado'}
      </span>
    )
  } else if (monthlyPending && kind === 'live') {
    pay = <span className={cn('text-xs font-medium', TONE_TEXT.warning)}>Por mes</span>
  }

  const name =
    booking.type === 'tournament' && !booking.guestName ? 'Torneo' : rowDisplayName(booking)
  const played = Math.min(
    1,
    Math.max(0, (nowMs - booking.startsAtMs) / (booking.endsAtMs - booking.startsAtMs)),
  )

  // oxlint-disable-next-line react/jsx-key -- MetaLine le pone key a cada parte
  const whenNode = due ? (
    <span className={cn('font-medium', TONE_TEXT.destructive)}>{when}</span>
  ) : (
    when
  )
  const stripeTone: StatusTone | undefined = due ? 'destructive' : paid ? 'success' : undefined

  return (
    <li className={cn(ROW_CELL, rowStripe(stripeTone))}>
      <button
        type="button"
        onClick={() => onOpenBooking(booking.id)}
        aria-haspopup="dialog"
        className={cn(
          'block w-full text-left transition-colors hover:bg-accent/50 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
          LIST_ROW_PAD,
        )}
      >
        <span className="flex flex-wrap items-start gap-x-3 gap-y-2">
          <span className="min-w-36 flex-1">
            <span className="block truncate text-sm font-semibold text-foreground">
              {courtName}
            </span>
            <span className="line-clamp-2 break-words text-base font-medium text-foreground">
              {name}
            </span>
            <MetaLine
              className="text-xs tabular-nums text-muted-foreground"
              parts={[whenNode, badge, note, more]}
            />
          </span>
          {pay && <span className="ml-auto shrink-0 self-center text-right">{pay}</span>}
        </span>
        <span className="mt-2 flex items-center gap-2.5 text-xs tabular-nums text-muted-foreground">
          <span className="w-9 shrink-0">{booking.timeStart}</span>
          <span
            aria-hidden
            className="relative h-1 flex-1 overflow-hidden rounded-full bg-muted dark:bg-white/10"
          >
            <span
              className={cn(
                'absolute inset-y-0 left-0 rounded-full',
                due ? 'bg-destructive' : 'bg-success',
              )}
              style={{ width: `${Math.round(played * 100)}%` }}
            />
          </span>
          <span className="w-9 shrink-0 text-right">{booking.timeEnd}</span>
        </span>
      </button>
    </li>
  )
}

function Amount({ cents, className }: { cents: number; className?: string }) {
  return (
    <span
      className={cn(
        'shrink-0 whitespace-nowrap font-display text-base font-semibold tabular-nums text-foreground',
        className,
      )}
    >
      {formatArs(cents)}
    </span>
  )
}

/**
 * "Cobrar $X" con un punto que late: lo único que se mueve en Hoy, y solo
 * mientras haya un turno jugado sin cobrar (pedido del dueño, 2026-09-25). Quien
 * pidió menos movimiento en su sistema ve el punto quieto. Parece un botón pero es
 * parte de la fila, que es el botón.
 */
function ChargeNowButton({ cents }: { cents: number }) {
  // Rediseño de botones (2026-12-03): sigue en rojo, ahora en píldora con el ícono en un círculo
  // blanco. El círculo es el que late.
  return (
    <span className="inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-full bg-destructive py-1 pr-3.5 pl-1 text-sm font-semibold text-white">
      <span aria-hidden className="relative grid size-7 shrink-0 place-items-center">
        <span className="absolute inset-0 rounded-full bg-white opacity-60 motion-safe:animate-ping" />
        <span className="relative grid size-7 place-items-center rounded-full bg-white text-destructive">
          <MoneyIcon className="size-4" />
        </span>
      </span>
      Cobrar <span className="font-display tabular-nums">{formatArs(cents)}</span>
    </span>
  )
}

/**
 * Lo que se jugó en días anteriores y nadie cobró: UN renglón con el total, no
 * una lista (Hoy es una pantalla de acción; una lista larga de atrasados la
 * convertía en otra cosa). "Ver y cobrar" abre la lista en un diálogo y cada
 * turno se cobra con el mismo modal que los de hoy.
 */
export function EarlierUnpaidBanner({
  bookings,
  count,
  pendingCents,
  courts,
  onOpenBooking,
}: {
  /** Los más recientes primero, hasta el tope que cargó la página. */
  bookings: EarlierBooking[]
  /** Todos los turnos no cobrados de la ventana, no solo los cargados. */
  count: number
  pendingCents: number
  courts: QueueCourt[]
  onOpenBooking: (bookingId: string) => void
}) {
  const [open, setOpen] = useState(false)
  const courtOf = courtLookup(courts)
  const notLoaded = count - bookings.length

  return (
    <>
      <ListCard>
        <ListRow
          onClick={() => setOpen(true)}
          ariaHaspopup="dialog"
          tone="destructive"
          title={count === 1 ? '1 turno no cobrado' : `${count} turnos no cobrados`}
          subtitle="de días anteriores"
          amount={{ text: formatArs(pendingCents), tone: 'destructive' }}
          status={{ text: 'Ver y cobrar', tone: 'destructive' }}
        />
      </ListCard>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader icon={<ReceiptIcon />} tone="danger">
            <DialogTitle>Turnos no cobrados</DialogTitle>
          </DialogHeader>
          {/* Lista de borde a borde (molde de modales, cabecera con ícono). La explicación larga
              va arriba de la lista y scrollea con ella: en la cabecera fija ocupaba media hoja.
              Sin pie. */}
          <DialogBody className="gap-0 p-0 pb-2 md:px-0">
            <DialogDescription className="border-b border-border px-5 py-3 md:px-6">
              Se jugaron en días anteriores y no se anotó el cobro. Si nadie lo anota, a las 24 h de
              terminado el sistema lo registra como cobrado en efectivo, aunque no se haya cobrado.
            </DialogDescription>
            <ol className="divide-y divide-border">
              {bookings.map((booking) => {
                const court = courtOf(booking.courtId)
                return (
                  <ListRow
                    key={booking.id}
                    tone="destructive"
                    onClick={() => {
                      setOpen(false)
                      onOpenBooking(booking.id)
                    }}
                    title={rowDisplayName(booking)}
                    subtitle={[
                      booking.dayLabel,
                      court?.name,
                      `${booking.timeStart}–${booking.timeEnd}`,
                      chargeSplit(booking, court?.capacity).note,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                    amount={{ text: formatArs(booking.pending ?? 0), tone: 'destructive' }}
                  />
                )
              })}
            </ol>
            {notLoaded > 0 && (
              <p className="border-t border-border px-5 py-3 text-sm text-muted-foreground md:px-6">
                {notLoaded === 1 ? 'Queda 1 más viejo' : `Quedan ${notLoaded} más viejos`}: están en{' '}
                <Link
                  href="/caja/cuentas"
                  className="font-medium text-emerald-700 hover:underline dark:text-emerald-400"
                >
                  Caja › Cuentas
                </Link>
                .
              </p>
            )}
          </DialogBody>
        </DialogContent>
      </Dialog>
    </>
  )
}

function courtLookup(courts: QueueCourt[]) {
  const byId = new Map(courts.map((c) => [c.id, c]))
  return (courtId: string) => byId.get(courtId)
}
