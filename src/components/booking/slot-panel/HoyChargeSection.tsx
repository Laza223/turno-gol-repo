'use client'

import { createPortal } from 'react-dom'
import { useState } from 'react'
import { Banknote, Check, RotateCw, UserCheck } from 'lucide-react'
import { SlideToConfirm } from '@/components/actions/slide-to-confirm'
import {
  newChargeLine,
  SplitPaymentFields,
  type ChargeLine,
} from '@/components/admin/SplitPaymentFields'
import { Button } from '@/components/ui/button'
import { DiscardRetry } from '@/components/admin/UnconfirmedRetry'
import { choiceChipClass, SegmentedControl } from '@/components/ui/segmented-control'
import { SelectMenu } from '@/components/ui/select-menu'
import {
  ConsumosAnotados,
  type ConsumosView,
} from '@/components/booking/slot-panel/ConsumosAnotados'
import {
  chargeCta,
  chargeSplit,
  chargeTabs,
  counterPaidCents,
  halfOfPending,
  teamDues,
  type ChargeMode,
  type ChargeTab,
} from '@/components/booking/slot-panel/charge-copy'
import {
  selectAllOnFocus,
  selectAllOnMouseDown,
} from '@/components/booking/slot-panel/select-all-on-focus'
import { useSlideRound } from '@/components/booking/slot-panel/use-slide-round'
import type { GridBooking } from '@/lib/booking/grid-cells'
import { formatArs } from '@/lib/format'
import { METHOD_LABELS, PAYMENT_METHOD_OPTIONS, type MethodKey } from '@/lib/payment-method'
import { TONE_TEXT } from '@/lib/status-tone'
import { cn } from '@/lib/utils'

const TAB_LABEL: Record<ChargeTab, string> = {
  all: 'Todo junto',
  teams: 'Por equipo',
  players: 'Por jugador',
}

/** Tope de líneas de un cobro (el menor de los schemas Zod de las tres acciones). */
const MAX_LINES = 5

const CHARGE_ICON = <Banknote aria-hidden className="size-4.5" />

/**
 * "Cobrar $ 60.000 y dar por jugado" partido en dos para el deslizable: el monto arriba y el
 * resto abajo, más chico (decisión 2026-12-03). El monto de `formatArs` lleva espacio duro, así
 * que el primer espacio común después de "Cobrar" es donde termina.
 */
/**
 * Si el hook va a mandar el cobro o lo va a frenar con un error (monto vacío, más de lo que
 * falta, consumos con "Otro"). El `onConfirm` del deslizable vuelve `false` en el segundo caso,
 * así el círculo vuelve al principio: el error lo dibuja la sección.
 */
function willSend(lines: ChargeLine[], pendingCents: number, withConsumos = false): boolean {
  if (lines.length === 0 || lines.some((l) => l.amountCents == null || l.amountCents <= 0)) {
    return false
  }
  if (withConsumos && lines[0]?.method === 'other') return false
  return lines.reduce((sum, l) => sum + (l.amountCents ?? 0), 0) <= pendingCents
}

function splitCta(cta: string): { label: string; detail?: string } {
  const match = /^(Cobrar [^ ]+) (?:· )?(.+)$/.exec(cta)
  return match ? { label: match[1]!, detail: match[2]! } : { label: cta }
}

/**
 * Cómo se cobra el turno, en el modal de Hoy. Tres formas para las tres cosas que
 * pasan en el mostrador: paga uno solo ("Todo junto"), paga cada equipo ("Por
 * equipo") o paga cada jugador lo suyo a medida que llega ("Por jugador").
 *
 * Todas cobran por la MISMA Server Action que el panel de la Grilla (el hook
 * `useSlotCharges`): cambia la forma de armar el cobro, no el cobro. El modal
 * queda abierto después de cada uno, así cobrarle a diez jugadores es tocar
 * "Pagó uno" diez veces, no abrir y cerrar diez paneles.
 *
 * `locked` cubre el cobro en curso Y el refresco posterior: hasta que llegan los
 * datos nuevos, los controles están apagados. Sin eso el segundo "Pagó uno"
 * saldría con el saldo viejo.
 */
export function HoyChargeSection({
  booking,
  mode,
  capacity,
  lines,
  onLinesChange,
  error,
  isPending,
  locked,
  onSubmit,
  onPartialCharge,
  onTeamCharge,
  retryTotal,
  retryRejection,
  onRetry,
  onDiscard,
  consumos,
  ctaTarget,
}: {
  booking: GridBooking
  mode: Exclude<ChargeMode, null>
  capacity: number | undefined
  lines: ChargeLine[]
  onLinesChange: (lines: ChargeLine[]) => void
  error: string | null
  /** Hay un cobro saliendo: los botones dicen "Procesando…". */
  isPending: boolean
  /** Cobro en curso o datos refrescándose: nada se puede tocar. */
  locked: boolean
  onSubmit: () => void
  onPartialCharge: (amountCents: number, method: MethodKey, team?: 1 | 2) => void
  onTeamCharge: (teamLines: ChargeLine[], team?: 1 | 2) => void
  /** Monto de un cobro que se cortó por la red y no se sabe si entró, o null. */
  retryTotal: number | null
  /** Con qué motivo rechazaron el reintento sin poder fijarse si el cobro entró, o null. */
  retryRejection: string | null
  onRetry: () => void
  /** Abandonar ese cobro sin saber si entró: se ofrece siempre, con el riesgo escrito. */
  onDiscard: () => void
  /**
   * Lo que pidieron durante el turno y quedó anotado (docs/decisions/2026-11-17-
   * consumos-anotados-al-turno.md). Sin anotados no hay bloque y el cobro queda como siempre.
   */
  consumos?: ConsumosView
  /**
   * Dónde va el deslizable de "Todo junto" (y su error) cuando el que llama tiene un pie fijo: el
   * modal de cobro lo pone en `DialogFooter` (molde de modales, 2026-12-04). Es un portal: el
   * deslizable sigue siendo de esta sección (mismo estado, misma clave y mismos handlers); solo
   * cambia dónde se dibuja. Sin destino, va acá abajo como siempre.
   */
  ctaTarget?: HTMLElement | null
}) {
  const pending = typeof booking.pending === 'number' ? booking.pending : 0
  const tabs = chargeTabs(booking, capacity)
  const consumosItems = consumos?.items ?? []
  const consumosCents = consumosItems.reduce((sum, c) => sum + c.totalAmount, 0)
  const [picked, setPicked] = useState<ChargeTab>(tabs.initial)
  // Si la pestaña elegida dejó de existir (se cobró lo suficiente para que "por
  // equipo" ya no tenga sentido), se cae a "todo junto" en vez de quedar en blanco.
  const tab = tabs.available.includes(picked) ? picked : 'all'
  const [playerMethod, setPlayerMethod] = useState<MethodKey>('cash')

  // Con un cobro sin confirmar no se puede armar otro: si el primero entró y el
  // segundo es igual, el servidor lo tomaría por un reintento y no lo cobraría.
  const awaitingRetry = retryTotal !== null
  const disabled = locked || awaitingRetry
  const total = lines.reduce((sum, l) => sum + (l.amountCents ?? 0), 0)
  // El monto en palabras recién cuando se toca, como en la tarjeta de cada equipo:
  // precargado repite el "Falta cobrar" que está justo arriba.
  const touched = lines.length > 1 || lines[0]?.amountCents !== pending
  // Los consumos se suman al cobro solo con UN medio de pago: partido entre varios no
  // hay a cuál de los dos circuitos (cancha o cantina) le toca cada línea.
  const canIncludeConsumos = lines.length === 1
  const includeConsumos =
    consumosItems.length > 0 && Boolean(consumos?.include) && canIncludeConsumos
  const extraCents = includeConsumos ? consumosCents : 0
  const slide = useSlideRound(isPending)
  const cta = splitCta(chargeCta(mode, pending, total, extraCents))

  // Lo que cobra se desliza; con mouse es un clic (decisión 2026-12-03).
  const chargeSlide = awaitingRetry ? null : (
    <SlideToConfirm
      key={slide.round}
      pending={isPending}
      label={cta.label}
      detail={cta.detail}
      icon={CHARGE_ICON}
      // Mientras llegan los anotados no se cobra: sin saber si hay, saldría solo la cancha.
      disabled={disabled || Boolean(consumos?.loading)}
      onConfirm={() => {
        const sends = willSend(lines, pending, includeConsumos)
        slide.arm()
        onSubmit()
        return sends
      }}
    />
  )
  const errorText = error ? (
    // red-700/red-300 (idiom de `status-tone.ts`), no `text-destructive`: el
    // token es red-600 en los DOS temas y sobre la superficie oscura da 3.87:1.
    <p role="alert" className="text-sm text-red-700 dark:text-red-300">
      {error}
    </p>
  ) : null
  // En "Todo junto", con pie fijo, el deslizable y su error van juntos al pie.
  const footerCta = tab === 'all' && ctaTarget ? ctaTarget : null

  return (
    <section className="flex flex-col gap-3">
      {tabs.available.length > 1 && (
        <div>
          <p className="mb-1.5 text-xs font-medium text-muted-foreground">¿Cómo pagan?</p>
          <SegmentedControl
            aria-label="Cómo pagan"
            value={tab}
            onValueChange={setPicked}
            disabled={disabled}
            options={tabs.available.map((t) => ({ value: t, label: TAB_LABEL[t] }))}
            className="flex gap-1.5"
            // Lo elegido con borde y tinte, no en verde sólido: el verde es del
            // botón que cobra, y con la pestaña también en verde "Por equipo"
            // tenía tres losas gritando a la vez.
            itemClassName={(active) =>
              cn(
                // Tres en fila: sin circulito, la elegida con tilde (decisión 2026-12-03).
                choiceChipClass(active, { dot: tabs.available.length < 3 }),
                // `px-1` en el teléfono: con `px-2`, a 375 px "Por jugador" se partía
                // en dos renglones dentro de un segmento de 94 px.
                'flex-1 px-1 text-sm sm:px-2',
              )
            }
          />
        </div>
      )}

      {tab === 'all' && (
        <>
          {consumos && consumosItems.length > 0 && (
            <ConsumosAnotados
              consumos={consumos}
              disabled={disabled}
              canInclude={canIncludeConsumos}
            />
          )}
          {consumos?.failed && (
            // "No hay anotados" y "no pudimos ver" no son lo mismo: sin este aviso un fallo
            // de lectura cobraba solo la cancha y las birras quedaban como fiado.
            <div
              role="status"
              className="flex items-center justify-between gap-2 rounded-xl border border-border bg-muted/30 px-3 py-2"
            >
              <p className={cn('text-sm font-medium', TONE_TEXT.warning)}>
                No pudimos ver si hay consumos anotados.
              </p>
              <Button
                type="button"
                variant="link"
                onClick={consumos.onRetry}
                disabled={disabled}
                className="shrink-0"
              >
                Reintentar
              </Button>
            </div>
          )}
          <div onFocus={selectAllOnFocus} onMouseDown={selectAllOnMouseDown}>
            <SplitPaymentFields
              lines={lines}
              onChange={onLinesChange}
              // Con los consumos tildados, un solo medio de pago para todo.
              maxLines={includeConsumos ? 1 : MAX_LINES}
              disabled={disabled}
              idPrefix="hoy-cobro"
              showWords={touched}
            />
          </div>
          {!footerCta && chargeSlide}
        </>
      )}

      {tab !== 'all' && consumosItems.length > 0 && (
        <p className="text-xs text-muted-foreground">
          También hay {formatArs(consumosCents)} de consumos anotados: se cobran en “Todo junto”.
        </p>
      )}

      {tab === 'teams' && (
        <TeamsTab
          booking={booking}
          capacity={capacity}
          disabled={disabled}
          isPending={isPending}
          onTeamCharge={onTeamCharge}
          onPartialCharge={onPartialCharge}
        />
      )}

      {tab === 'players' && (
        <PlayersTab
          booking={booking}
          capacity={capacity}
          method={playerMethod}
          onMethodChange={setPlayerMethod}
          disabled={disabled}
          isPending={isPending}
          onPartialCharge={onPartialCharge}
        />
      )}

      {footerCta
        ? createPortal(
            <>
              {errorText}
              {chargeSlide}
            </>,
            footerCta,
          )
        : errorText}
      {awaitingRetry && (
        <>
          {retryRejection && (
            <p role="alert" className="text-sm font-medium text-red-700 dark:text-red-300">
              {retryRejection}
            </p>
          )}
          <p role="alert" className="text-sm text-red-700 dark:text-red-300">
            Se cortó la conexión y no sabemos si ese cobro entró. Reintentalo antes de cobrar otra
            cosa: si ya había entrado, no se cobra dos veces.
          </p>
          {/* Reintenta el mismo cobro con la misma clave: no puede cobrar dos veces. */}
          <Button
            type="button"
            onClick={onRetry}
            disabled={locked}
            isLoading={isPending}
            className="w-full"
          >
            {!isPending && <RotateCw aria-hidden />}
            {isPending ? 'Cobrando...' : `Reintentar cobro de ${formatArs(retryTotal)}`}
          </Button>
          <DiscardRetry disabled={locked} onDiscard={onDiscard} />
        </>
      )}
    </section>
  )
}

/**
 * Los dos equipos lado a lado, cada uno con lo que le falta y su propio
 * "Cobrar". Cada cobro se guarda con su equipo (decisión del dueño, 2026-09-25,
 * que reabre la del 2026-09-15): si alguien del Equipo 2 paga $ 6.000, se le
 * descuentan al Equipo 2 y no al total. Lo cobrado sin equipo (cobros viejos o
 * "Todo junto") se le cuenta primero al Equipo 1, como antes (`teamDues`).
 *
 * Un equipo que pagó queda con su tilde y sin formulario; el otro sigue
 * debiendo hasta que pague, aunque se cierre el modal y se vuelva otro día.
 */
function TeamsTab({
  booking,
  capacity,
  disabled,
  isPending,
  onTeamCharge,
  onPartialCharge,
}: {
  booking: GridBooking
  capacity: number | undefined
  disabled: boolean
  isPending: boolean
  onTeamCharge: (teamLines: ChargeLine[], team?: 1 | 2) => void
  onPartialCharge: (amountCents: number, method: MethodKey, team?: 1 | 2) => void
}) {
  const pending = typeof booking.pending === 'number' && booking.pending > 0 ? booking.pending : 0
  const dues = teamDues(booking)
  // La mitad de cada equipo sobre lo que se cobra en el mostrador (sin la seña):
  // lo que ya puso cada uno es su mitad menos lo que le falta.
  const base = pending + counterPaidCents(booking)
  const half1 = halfOfPending(base)
  const teams = [
    { team: 1 as const, due: dues.team1Cents, half: half1 },
    { team: 2 as const, due: dues.team2Cents, half: base - half1 },
  ]
  const playerCents = chargeSplit(booking, capacity).shareCents
  // Con los dos equipos debiendo y alguno que ya puso algo, las dos tarjetas
  // guardan el renglón de "Ya pagó": los campos y los botones quedan a la misma altura.
  const reserveNote =
    teams.every(({ due }) => due > 0) && teams.some(({ due, half }) => half - due > 0)

  return (
    // Lado a lado; si un equipo divide su pago en dos medios, una debajo de la otra:
    // en media tarjeta el segundo monto no entra al lado de su medio de pago.
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:has-[[data-split]]:grid-cols-1">
      {teams.map(({ team, due, half }) => (
        // La key lleva el monto: cuando entra un cobro y lo que falta cambia, la
        // tarjeta se rearma con la plata nueva en vez de dejar la vieja tipeada.
        <TeamCard
          key={`${team}-${due}`}
          team={team}
          due={due}
          bookingPending={pending}
          paidCents={Math.max(0, half - due)}
          reserveNote={reserveNote}
          playerCents={playerCents}
          disabled={disabled}
          isPending={isPending}
          onCharge={onTeamCharge}
          onPlayerCharge={onPartialCharge}
        />
      ))}
    </div>
  )
}

function TeamCard({
  team,
  due,
  bookingPending,
  paidCents,
  reserveNote,
  playerCents,
  disabled,
  isPending,
  onCharge,
  onPlayerCharge,
}: {
  team: 1 | 2
  due: number
  /**
   * Lo pendiente del turno entero: es contra lo que valida `submitTeamCharge`. Con `due` el
   * deslizable volvía al principio como si fallara mientras el cobro igual salía.
   */
  bookingPending: number
  /** Lo que ya puso este equipo para su mitad. */
  paidCents: number
  /** Guardar el renglón de "Ya pagó" aunque este equipo no haya puesto nada. */
  reserveNote: boolean
  /** Lo que pone un jugador, si se sabe cuántos entran en la cancha. */
  playerCents: number | null
  disabled: boolean
  isPending: boolean
  onCharge: (teamLines: ChargeLine[], team?: 1 | 2) => void
  onPlayerCharge: (amountCents: number, method: MethodKey, team?: 1 | 2) => void
}) {
  const [lines, setLines] = useState<ChargeLine[]>(() => [newChargeLine(due, 'cash', team)])
  const line = lines[0]
  const amount = lines.reduce((sum, l) => sum + (l.amountCents ?? 0), 0)
  // El monto en palabras recién cuando se toca: precargado es el "Falta" de arriba,
  // y repetido en media tarjeta ocupa tres renglones (en la notebook del mostrador
  // empujaba "Pagó uno" fuera de la vista).
  const touched = lines.length > 1 || line?.amountCents !== due
  const slide = useSlideRound(isPending)

  if (due === 0) {
    return (
      <div
        role="group"
        aria-label={`Equipo ${team}`}
        // Arriba y no estirada al alto de la otra: una caja verde vacía del tamaño
        // de la tarjeta que todavía debe distraía de la que hay que cobrar.
        className="flex flex-col gap-1 self-start rounded-xl border border-success/30 bg-success/5 p-4 dark:bg-success/10"
      >
        <p className="flex items-center justify-between gap-2 text-sm font-semibold text-foreground">
          Equipo {team}
          <span className={cn('inline-flex items-center gap-1', TONE_TEXT.success)}>
            <Check aria-hidden className="h-4 w-4" />
            Pagó
          </span>
        </p>
        {paidCents > 0 && (
          <p className="text-xs tabular-nums text-muted-foreground">
            {formatArs(paidCents)} cobrados
          </p>
        )}
      </div>
    )
  }

  // "Pagó uno" con el equipo: el caso del complejo piloto, que cobra jugador por
  // jugador pero quiere saber de qué equipo es cada uno. Solo si falta más que
  // una parte: si falta justo una, el "Cobrar" de arriba ya es ese cobro.
  const canChargePlayer = playerCents !== null && due > playerCents

  return (
    <div
      role="group"
      aria-label={`Equipo ${team}`}
      data-split={lines.length > 1 || undefined}
      className="flex flex-col gap-3 rounded-xl border border-border p-4"
      onFocus={selectAllOnFocus}
      onMouseDown={selectAllOnMouseDown}
    >
      <div>
        <p className="flex items-baseline justify-between gap-2 text-sm font-semibold text-foreground">
          Equipo {team}
          <span className="tabular-nums">
            <span className="font-normal text-muted-foreground">Falta </span>
            {formatArs(due)}
          </span>
        </p>
        {reserveNote && (
          <p className="mt-0.5 min-h-4 text-xs tabular-nums text-muted-foreground">
            {paidCents > 0 && `Ya pagó ${formatArs(paidCents)}`}
          </p>
        )}
      </div>
      <SplitPaymentFields
        lines={lines}
        onChange={setLines}
        maxLines={3}
        disabled={disabled}
        idPrefix={`hoy-equipo-${team}`}
        groupLabel={`del Equipo ${team}`}
        showWords={touched}
      />
      {/* El nombre accesible es "Cobrar $ 24.000 al Equipo 1": contiene el texto visible
          (WCAG 2.5.3) y la segunda línea dice de qué equipo. */}
      <SlideToConfirm
        key={slide.round}
        pending={isPending}
        label={`Cobrar ${formatArs(amount)}`}
        detail={`al Equipo ${team}`}
        icon={CHARGE_ICON}
        disabled={disabled || amount <= 0}
        onConfirm={() => {
          const sends = willSend(lines, bookingPending)
          slide.arm()
          onCharge(lines, team)
          return sends
        }}
      />
      {canChargePlayer && (
        // Un toque por jugador: deslizar diez veces cansa (decisión 2026-12-03).
        <Button
          type="button"
          onClick={() => onPlayerCharge(playerCents, line?.method ?? 'cash', team)}
          disabled={disabled}
          aria-label={`Pagó uno · ${formatArs(playerCents)} del Equipo ${team}`}
          className="w-full"
        >
          <UserCheck aria-hidden />
          Pagó uno · {formatArs(playerCents)}
        </Button>
      )}
    </div>
  )
}

/**
 * "Pagó uno", el botón que más se toca: uno por jugador. Muestra cuánta gente ya
 * puso, que es lo que evita cobrarle dos veces al mismo. El monto sale del
 * precio del turno dividido por los jugadores de la cancha; con el turno casi
 * saldado cobra lo que queda y no más.
 */
function PlayersTab({
  booking,
  capacity,
  method,
  onMethodChange,
  disabled,
  isPending,
  onPartialCharge,
}: {
  booking: GridBooking
  capacity: number | undefined
  method: MethodKey
  onMethodChange: (method: MethodKey) => void
  disabled: boolean
  isPending: boolean
  onPartialCharge: (amountCents: number, method: MethodKey) => void
}) {
  const pending = typeof booking.pending === 'number' ? booking.pending : 0
  const share = chargeSplit(booking, capacity).shareCents ?? 0
  const amount = Math.min(share, pending)
  // Cuánta gente ya pagó lo dice el resumen de arriba (`SlotPriceSummary`): repetirlo
  // acá sería el mismo dato dos veces. Solo se aclara el caso vacío.
  const status = counterPaidCents(booking) === 0 ? 'Todavía no pagó nadie' : null

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm tabular-nums text-muted-foreground">
        {status
          ? `${status} · Cada uno paga ${formatArs(share)}`
          : `Cada uno paga ${formatArs(share)}`}
      </p>
      <div className="flex items-stretch gap-2">
        <SelectMenu
          id="hoy-jugador-metodo"
          aria-label={`Medio de pago de este jugador: ${METHOD_LABELS[method]}`}
          value={method}
          onChange={(v) => onMethodChange(v as MethodKey)}
          options={PAYMENT_METHOD_OPTIONS}
          disabled={disabled}
          // La misma superficie y alto que el resto del modal: con `bg-background`
          // y 56 px era un hueco oscuro más grande que el botón de "Todo junto".
          className="h-12 w-36 shrink-0 rounded-lg bg-card"
        />
        {/* Un toque por jugador: deslizar diez veces cansa (decisión 2026-12-03). */}
        <Button
          type="button"
          onClick={() => onPartialCharge(amount, method)}
          disabled={disabled || amount <= 0}
          aria-busy={isPending || undefined}
          className="h-12 min-w-0 flex-1 md:h-12"
        >
          {!isPending && <UserCheck aria-hidden />}
          {isPending ? 'Procesando…' : `Pagó uno · ${formatArs(amount)}`}
        </Button>
      </div>
    </div>
  )
}
