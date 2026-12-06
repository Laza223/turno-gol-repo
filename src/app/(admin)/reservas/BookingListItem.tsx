import Link from 'next/link'
import { Ban } from 'lucide-react'
import { cn } from '@/lib/utils'
import { LIST_ROW_PAD, ListRow, rowStripe, type ListRowText } from '@/components/ui/list-row'
import { formatArs, formatTime } from '@/lib/format'
import { TONE_TEXT, type StatusTone } from '@/lib/status-tone'
import { SLOT_DURATION_MINUTES } from '@/shared/constants'
import { hhmmToMins } from '@/shared/time/operating-day'
import { reservaHasEnded, reservaIsLive } from './status-visual'
import { agendaMoneyCell } from './money-line'
import type { ReservaListRow } from './queries'

// Función aparte, no `Date.now()` directo en el cuerpo del componente:
// react-compiler marca como impura una llamada directa a un builtin conocido
// (Date.now, Math.random) DENTRO de un componente, pero no puede saberlo de
// una función común — mismo patrón que `mis-reservas/page.tsx`. Server
// Component: no hace falta un reloj reactivo, `Date.now()` en el server alcanza.
function nowMs(): number {
  return Date.now()
}

/** El nombre que se lee de un turno: el del jugador, el del invitado o "Bloqueo". */
export function clientName(
  booking: Pick<ReservaListRow, 'playerName' | 'guestName' | 'type'>,
): string {
  if (booking.type === 'block') return 'Bloqueo'
  return booking.playerName ?? booking.guestName ?? 'Sin nombre'
}

/**
 * Duración del turno en minutos, sobre el eje continuo de `hhmmToMins` (mismo
 * helper que usa `operating-day.ts` para todo lo demás — nunca reimplementar
 * esta aritmética). Suma 24h cuando el fin "da la vuelta" (`'24:00'`, o un
 * evento que cruza la medianoche en un complejo `closes_next_day`).
 */
function durationMinutes(timeStart: string, timeEnd: string): number {
  const start = hhmmToMins(timeStart)
  const end = hhmmToMins(timeEnd)
  return end > start ? end - start : end + 24 * 60 - start
}

/**
 * Chip neutro de "qué es" el turno — SOLO si no es un turno común de 60 min.
 * "Online" queda afuera a propósito: no hay forma de saberlo sin sumar otra
 * columna al SELECT (`created_by_staff` NULL no alcanza — también lo tienen
 * los turnos fijos de abonado nacidos del worker, ver el comentario en
 * `booking.service.ts`), y el presupuesto de este cambio solo admite `phone`.
 */
function typeChip(booking: Pick<ReservaListRow, 'type' | 'timeStart' | 'timeEnd'>): string | null {
  if (booking.type === 'fixed') return 'Fijo'
  if (booking.type === 'spontaneous') {
    const minutes = durationMinutes(booking.timeStart, booking.timeEnd)
    if (minutes > SLOT_DURATION_MINUTES) return `Evento · ${Math.round(minutes / 60)} h`
  }
  return null
}

function buildAriaLabel({
  timeRange,
  courtName,
  name,
  live,
  money,
}: {
  timeRange: string
  courtName: string
  name: string
  live: boolean
  money: { text: string }
}): string {
  return [`Turno ${timeRange}`, courtName, name, live ? 'se juega' : null, money.text]
    .filter(Boolean)
    .join(', ')
}

/**
 * La plata de la fila partida en lo que lleva el renglón común: el monto, UNA palabra de estado y
 * el color de la franja (tarjetas y listas, 2026-12-05). Sale de `agendaMoneyCell`, que sigue
 * siendo la única que decide qué se dice de la plata. Lo que todavía no se jugó va sin franja y
 * con el monto en gris; cancelada, expirada y ausente quedan en gris (el ausente no es deuda).
 */
function rowMoney(
  booking: Pick<ReservaListRow, 'priceSnapshot'>,
  money: { text: string; tone: StatusTone },
  live: boolean,
): { amount?: ListRowText; status?: ListRowText; tone?: StatusTone } {
  const text = money.text
  const price = formatArs(booking.priceSnapshot)
  const plain = money.tone === 'neutral' && /^(\$|Falta )/.test(text)
  if (live && (plain || text === '')) {
    return {
      amount: text ? { text } : undefined,
      status: { text: 'Se juega', tone: 'success' },
      tone: 'success',
    }
  }
  if (text === 'Pagado') {
    return { amount: { text: price }, status: { text, tone: 'success' }, tone: 'success' }
  }
  if (text === 'Esperando seña') {
    return { amount: { text: price }, status: { text, tone: 'warning' }, tone: 'warning' }
  }
  if (money.tone === 'destructive') {
    // "No cobrado · $ X" o "Falta $ X": el monto en rojo y la palabra aparte.
    const amount = text.slice(text.lastIndexOf('$'))
    const word = text.startsWith('Falta') ? 'Falta cobrar' : 'No cobrado'
    return {
      amount: { text: amount, tone: 'destructive' },
      status: { text: word, tone: 'destructive' },
      tone: 'destructive',
    }
  }
  if (plain) return { amount: { text } }
  if (!text) return {}
  const stateTone = money.tone === 'neutral' ? undefined : money.tone
  return { status: { text, tone: stateTone }, tone: stateTone }
}

function TypeChip({ label }: { label: string }) {
  return (
    <span className="inline-flex h-5 shrink-0 items-center rounded-full bg-muted px-2 text-xs font-medium text-muted-foreground">
      {label}
    </span>
  )
}

/**
 * Fila de la Agenda (`/reservas`). Una sola lectura de la plata (ver
 * `agendaMoneyCell`): nada de badge de estado + píldora "No cobrado" +
 * segunda línea de seña apiladas, como tenía el listado por pestañas. La fila
 * entera es un link a `/reservas/[id]`.
 *
 * Angosto (teléfono): el renglón común del panel (`ListRow`, auditoría mobile
 * 2026-12): el nombre y "hora · cancha · tipo" a la izquierda, la plata y "En
 * juego" a la derecha. Antes eran dos renglones con medio vacío y entraban 5
 * turnos por pantalla. Ancho (`lg:`): columnas fijas, con el teléfono como
 * segunda línea del nombre.
 */
export function BookingListItem({ booking }: { booking: ReservaListRow }) {
  const ended = reservaHasEnded(booking, nowMs())
  const live = reservaIsLive(booking, nowMs())
  const isBlock = booking.type === 'block'
  const name = clientName(booking)
  const timeRange = `${formatTime(booking.timeStart)}–${formatTime(booking.timeEnd)}`
  const money = agendaMoneyCell(booking, ended)
  const chip = typeChip(booking)

  const ariaLabel = buildAriaLabel({ timeRange, courtName: booking.courtName, name, live, money })

  const { amount, status, tone } = rowMoney(booking, money, live)
  // Si la palabra de la derecha es de la plata ("Pagado", "Esperando seña"), que se está jugando
  // lo dice la línea gris: un turno pagado online que se juega ahora no pierde el "Se juega".
  const liveAside = live && status?.text !== 'Se juega'
  const subtitleText = [formatTime(booking.timeStart), booking.courtName, chip]
    .filter(Boolean)
    .join(' · ')
  const subtitle = liveAside ? (
    <>
      <span className={cn('font-medium', TONE_TEXT.success)}>Se juega</span> · {subtitleText}
    </>
  ) : (
    subtitleText
  )

  return (
    <li>
      <ListRow
        item={false}
        className="lg:hidden"
        href={`/reservas/${booking.id}`}
        ariaLabel={ariaLabel}
        leading={isBlock ? <Ban aria-hidden className="h-4 w-4" /> : undefined}
        title={name}
        subtitle={subtitle}
        amount={amount}
        status={status}
        tone={tone ?? null}
      />
      <article
        aria-label={ariaLabel}
        className={cn(
          'group relative hidden min-h-14 flex-row items-center gap-3 transition-colors hover:bg-accent/50 lg:flex',
          LIST_ROW_PAD,
          rowStripe(tone),
        )}
      >
        <Link
          href={`/reservas/${booking.id}`}
          aria-label={ariaLabel}
          className="absolute inset-0 z-0 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        />

        {/* Ancho: columnas fijas. */}
        <div className="flex w-24 shrink-0 flex-col">
          <span className="text-sm tabular-nums text-foreground">{timeRange}</span>
          {liveAside && (
            <span className={cn('text-xs font-medium', TONE_TEXT.success)}>Se juega</span>
          )}
        </div>
        <div className="w-28 shrink-0 truncate text-sm text-muted-foreground">
          {booking.courtName}
        </div>
        <div className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5 truncate text-sm font-semibold text-foreground">
            {isBlock && <Ban aria-hidden className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />}
            {name}
          </span>
          {!isBlock && booking.phone && (
            <div className="truncate text-xs text-muted-foreground">{booking.phone}</div>
          )}
        </div>
        <div className="w-28 shrink-0">{chip && <TypeChip label={chip} />}</div>
        <div className="flex w-32 shrink-0 flex-col items-end gap-0.5 text-right">
          {amount?.text && (
            <span
              className={cn(
                'whitespace-nowrap text-sm tabular-nums',
                amount.tone ? cn(TONE_TEXT[amount.tone], 'font-semibold') : 'text-foreground',
              )}
            >
              {amount.text}
            </span>
          )}
          {status?.text && (
            <span
              className={cn(
                'whitespace-nowrap text-xs font-medium',
                status.tone ? TONE_TEXT[status.tone] : 'text-muted-foreground',
              )}
            >
              {status.text}
            </span>
          )}
        </div>
      </article>
    </li>
  )
}
