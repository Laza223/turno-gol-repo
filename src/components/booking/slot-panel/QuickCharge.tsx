'use client'

import { useState, type FormEvent } from 'react'
import { CheckIcon, MinusIcon, MoneyIcon, PlusIcon, UserCheckIcon } from '@phosphor-icons/react/ssr'
import { SlideToConfirm } from '@/components/actions/slide-to-confirm'
import { Button } from '@/components/ui/button'
import { MoneyInput } from '@/components/ui/money-input'
import { PaymentMethodChips } from '@/components/ui/payment-method-chips'
import { choiceChipClass } from '@/components/ui/segmented-control'
import { formatArs } from '@/lib/format'
import type { MethodKey } from '@/lib/payment-method'
import { TONE_TEXT } from '@/lib/status-tone'
import { cn } from '@/lib/utils'
import type { GridBooking } from '@/lib/booking/grid-cells'
import {
  initialQuickSelection,
  planQuickCharge,
  quickChargeOptions,
  selectionAmount,
  type QuickChargeOptions,
  type QuickChargePlan,
  type QuickSelection,
} from './quick-charge'
import { selectAllOnFocus, selectAllOnMouseDown } from './select-all-on-focus'
import { useSlideRound } from './use-slide-round'

const CHARGE_ICON = <MoneyIcon aria-hidden className="size-4.5" />

/** Con mouse o trackpad (`pointer: fine`), Enter cobra aunque sea todo: ahí no hay deslizable. */
function hasFinePointer(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(pointer: fine)').matches
}

export type QuickChargeForm = {
  options: QuickChargeOptions
  selection: QuickSelection
  amountCents: number | null
  method: MethodKey
  plan: QuickChargePlan
  canchaCents: number
  /** "Todo" o un equipo (un equipo pagado no se elige). */
  pickChip: (chip: 'all' | 1 | 2) => void
  /** El contador de jugadores: `null` lo apaga. */
  setPlayers: (players: number | null) => void
  setAmount: (cents: number | null) => void
  setMethod: (method: MethodKey) => void
  /** Avisar que se mandó un cobro, para saber con qué arrancar cuando llegue el saldo nuevo. */
  noteSubmitted: () => void
  /**
   * Qué pasa con lo que falta en un pago parcial de un turno ya jugado (G9): `later`
   * lo deja debiendo (lo de siempre), `lost` lo anota como "No pagó" al cobrar.
   * Arranca en `later` con cada saldo nuevo: resignar plata se elige a propósito.
   */
  rest: 'later' | 'lost'
  setRest: (rest: 'later' | 'lost') => void
}

/**
 * El estado del bloque de cobro. Vive afuera de los campos porque el botón va en el pie
 * fijo del modal y los campos en el cuerpo, sin portales.
 *
 * Cuando el saldo cambia (entró un cobro, se anuló uno, se sumó cantina, otro turno),
 * el bloque se rearma con lo que corresponde: el otro equipo si uno ya pagó, otro
 * jugador si el último cobro fue por jugador, o todo lo que resta. Mientras el saldo
 * no cambia, lo que el dueño tipeó no se pisa.
 */
export function useQuickChargeForm({
  booking,
  capacity,
  canteenCents,
}: {
  booking: GridBooking
  capacity: number | undefined
  canteenCents: number
}): QuickChargeForm {
  const canchaCents =
    typeof booking.pending === 'number' && booking.pending > 0 ? booking.pending : 0
  const options = quickChargeOptions(booking, capacity)
  const syncKey = `${booking.id}|${canchaCents}|${canteenCents}|${booking.totalPaid ?? 0}`

  const init = (
    after: 'players' | 'other' | null,
  ): { selection: QuickSelection; amountCents: number | null } => {
    const selection = initialQuickSelection(booking, options, after)
    const amountCents =
      selectionAmount(selection, options, canchaCents, canteenCents) ?? canchaCents + canteenCents
    return { selection, amountCents }
  }

  const [lastKey, setLastKey] = useState(syncKey)
  const [lastBookingId, setLastBookingId] = useState(booking.id)
  // Qué se cobró recién desde acá: decide qué queda elegido cuando llega el saldo nuevo.
  // Vale para un solo rearmado (un cobro desde otro puesto no lo hereda).
  const [lastSubmit, setLastSubmit] = useState<'players' | 'other' | null>(null)
  const [state, setState] = useState(() => init(null))
  const [method, setMethod] = useState<MethodKey>('cash')
  const [rest, setRest] = useState<'later' | 'lost'>('later')

  // Patrón "estado derivado al cambiar una prop" (sin useEffect), igual que el modal.
  if (syncKey !== lastKey) {
    setLastKey(syncKey)
    const otherBooking = booking.id !== lastBookingId
    if (otherBooking) {
      setLastBookingId(booking.id)
      setMethod('cash')
    }
    setLastSubmit(null)
    setRest('later')
    setState(init(otherBooking ? null : lastSubmit))
  }

  const { selection, amountCents } = state
  const team = selection.chip === 1 || selection.chip === 2 ? selection.chip : undefined
  const plan = planQuickCharge({
    canchaCents,
    canteenCents,
    amountCents,
    method,
    team,
    players: selection.players ?? undefined,
  })

  function select(next: QuickSelection) {
    setState({
      selection: next,
      amountCents: selectionAmount(next, options, canchaCents, canteenCents) ?? amountCents,
    })
  }

  return {
    options,
    selection,
    amountCents,
    method,
    plan,
    canchaCents,
    pickChip: (chip) => {
      if (chip === 'all') return select({ chip: 'all', players: null })
      // Tocar el equipo elegido lo suelta; si había contador, sigue el contador solo.
      if (selection.chip === chip) return select({ chip: null, players: selection.players })
      select({ chip, players: selection.players })
    },
    setPlayers: (players) =>
      select({ chip: selection.chip === 'all' ? null : selection.chip, players }),
    // Tipear a mano suelta "Todo" y el contador (el monto ya no es el de ellos); el
    // equipo queda: "este pago es del Equipo 1" sigue siendo cierto.
    setAmount: (cents) =>
      setState({ selection: { chip: team ?? null, players: null }, amountCents: cents }),
    setMethod,
    noteSubmitted: () => setLastSubmit(selection.players !== null ? 'players' : 'other'),
    rest,
    setRest,
  }
}

/**
 * Los campos del cobro (Caja Rápida, docs/decisions/2026-12-04-caja-rapida.md): atajos
 * arriba ("Todo", cada equipo y el contador de jugadores), un solo campo de monto que
 * los atajos precargan y el dueño puede pisar, y el medio de pago en un toque. Enter en
 * el campo cobra.
 */
export function QuickChargeFields({
  form,
  disabled,
  idPrefix,
  onSubmit,
  slideOnly = false,
}: {
  form: QuickChargeForm
  disabled: boolean
  idPrefix: string
  /** Enter: lo mismo que el botón del pie. */
  onSubmit: () => void
  /** El botón del pie se desliza aunque el pago sea parcial ("No los van a pagar"). */
  slideOnly?: boolean
}) {
  const { options, selection, plan } = form
  const amountId = `${idPrefix}-monto`
  const errorId = `${idPrefix}-error`
  const blocked = plan.kind === 'blocked' && form.amountCents !== null ? plan : null

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (disabled) return
    // Con el dedo, cobrar todo se desliza (no se esquiva con Enter); un pago parcial sí.
    if ((plan.kind === 'full' || slideOnly) && !hasFinePointer()) {
      ;(document.activeElement as HTMLElement | null)?.blur()
      return
    }
    onSubmit()
  }

  const share = options.share
  const players = selection.players

  return (
    // Sin `action`: React 19 resetea los forms con action al terminar y el monto volvería
    // al de montaje.
    <form noValidate onSubmit={submit} className="flex flex-col gap-3" aria-label="Cobrar">
      <div role="group" aria-label="Qué pagan" className="flex flex-wrap gap-1.5">
        <button
          type="button"
          aria-pressed={selection.chip === 'all'}
          disabled={disabled}
          onClick={() => form.pickChip('all')}
          className={cn(choiceChipClass(selection.chip === 'all', { dot: false }), 'px-4')}
        >
          Todo
        </button>
        {options.teams?.map((t) =>
          t.paid ? (
            // El equipo que ya pagó queda a la vista pero quieto, en verde de "listo":
            // no se confunde con el tilde de "elegido".
            <span
              key={t.team}
              className={cn(
                'inline-flex h-12 items-center gap-1 rounded-full border-[1.5px] border-dashed border-border px-3.5 text-[13px] font-medium md:h-10',
                TONE_TEXT.success,
              )}
            >
              <CheckIcon aria-hidden className="h-4 w-4" />
              Equipo {t.team} pagó
            </span>
          ) : (
            <button
              key={t.team}
              type="button"
              aria-pressed={selection.chip === t.team}
              disabled={disabled}
              onClick={() => form.pickChip(t.team)}
              className={cn(choiceChipClass(selection.chip === t.team, { dot: false }), 'px-4')}
            >
              Equipo {t.team}
            </button>
          ),
        )}
      </div>

      <div
        role="group"
        aria-label="Monto y jugadores"
        className="flex items-stretch gap-2"
        onFocus={selectAllOnFocus}
        onMouseDown={selectAllOnMouseDown}
      >
        <div
          className="min-w-0 flex-1"
          // Enter en el monto cobra. A mano y no por el envío implícito del form: los medios
          // de pago son radios de Radix, que meten inputs ocultos en el form, y con más de
          // un input el envío implícito depende del navegador. `preventDefault` evita que
          // salga dos veces donde el navegador sí lo hace.
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
            e.preventDefault()
            e.currentTarget.closest('form')?.requestSubmit()
          }}
        >
          <label htmlFor={amountId} className="sr-only">
            Monto
          </label>
          <MoneyInput
            id={amountId}
            valueCents={form.amountCents}
            onValueChange={form.setAmount}
            disabled={disabled}
            showWords={false}
            aria-invalid={blocked?.field === 'amount' || undefined}
            aria-describedby={blocked ? errorId : undefined}
          />
        </div>
        {share && (
          <div
            role="group"
            aria-label="Jugadores que pagan"
            className={cn(
              'flex shrink-0 items-center rounded-full border-[1.5px] transition-colors',
              players !== null
                ? 'border-primary bg-primary/10 dark:bg-primary/15'
                : 'border-foreground/30 bg-card',
            )}
          >
            <button
              type="button"
              aria-label="Un jugador menos"
              disabled={disabled || (players ?? 1) <= 1}
              onClick={() => form.setPlayers(Math.max(1, (players ?? 2) - 1))}
              className="grid h-12 w-10 place-items-center rounded-full text-foreground hover:bg-accent disabled:opacity-40 md:h-10"
            >
              <MinusIcon aria-hidden className="h-4 w-4" />
            </button>
            <button
              type="button"
              aria-pressed={players !== null}
              disabled={disabled}
              onClick={() => form.setPlayers(players === null ? 1 : null)}
              className={cn(
                'flex h-12 flex-col items-center justify-center px-1 text-center leading-tight md:h-10',
                players !== null ? 'font-semibold text-emerald-800 dark:text-emerald-300' : '',
              )}
            >
              <span className="flex items-center gap-1 text-[13px] tabular-nums">
                <UserCheckIcon aria-hidden className="h-3.5 w-3.5" />
                {players ?? 1} jug.
              </span>
              <span className="text-[11px] tabular-nums text-muted-foreground">
                {formatArs(share.cents * (players ?? 1))}
              </span>
            </button>
            <button
              type="button"
              aria-label="Un jugador más"
              disabled={disabled || (players ?? 0) >= share.maxCount}
              onClick={() => form.setPlayers(players === null ? 1 : players + 1)}
              className="grid h-12 w-10 place-items-center rounded-full text-foreground hover:bg-accent disabled:opacity-40 md:h-10"
            >
              <PlusIcon aria-hidden className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>

      <PaymentMethodChips
        aria-label="Medio de pago"
        value={form.method}
        onValueChange={form.setMethod}
        disabled={disabled}
        dot={false}
        // En la compu, los cuatro en un renglón con el ancho de su texto ("Mercado Pago" no
        // entra en un cuarto de 480 px); en el celular, de a dos.
        className="grid grid-cols-2 gap-1.5 md:flex md:flex-nowrap md:[&>*]:flex-auto md:[&>*]:whitespace-nowrap"
      />

      {blocked && (
        <p id={errorId} role="alert" className={cn('text-[13px]', TONE_TEXT.destructive)}>
          {blocked.reason}
        </p>
      )}
    </form>
  )
}

/**
 * "¿Y los $ X que faltan?" (G9, docs/planning/2026-12-06-grilla-compu/): con un pago
 * de menos en un turno ya jugado, decidir ahí mismo si el resto se cobra después
 * (queda debiendo, lo de siempre) o no lo van a pagar (se anota como "No pagó" al
 * cobrar, y se deshace desde el aviso).
 */
export function QuickChargeRest({
  value,
  onChange,
  restCents,
  disabled,
}: {
  value: 'later' | 'lost'
  onChange: (rest: 'later' | 'lost') => void
  restCents: number
  disabled: boolean
}) {
  const lost = value === 'lost'
  return (
    <div
      role="group"
      aria-label={`¿Y los ${formatArs(restCents)} que faltan?`}
      className={cn(
        'flex flex-col gap-2 rounded-xl border p-3 transition-colors',
        lost ? 'border-destructive/40 bg-destructive/5' : 'border-border bg-muted/40',
      )}
    >
      <p className="text-sm font-semibold text-foreground">
        ¿Y los {formatArs(restCents)} que faltan?
      </p>
      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          aria-pressed={!lost}
          disabled={disabled}
          onClick={() => onChange('later')}
          className={cn(choiceChipClass(!lost, { dot: false }), 'justify-center px-3')}
        >
          Los cobro después
        </button>
        <button
          type="button"
          aria-pressed={lost}
          disabled={disabled}
          onClick={() => onChange('lost')}
          className={cn(choiceChipClass(lost, { dot: false }), 'justify-center px-3')}
        >
          No los van a pagar
        </button>
      </div>
      <p className="text-[13px] text-muted-foreground">
        {lost
          ? 'Se anotan como "No pagó": no entran a la caja. Se puede deshacer.'
          : 'El turno queda debiendo hasta que los cobres.'}
      </p>
    </div>
  )
}

/**
 * El único botón verde del cobro. Si cubre todo lo que falta, "Cobrar $ X": se desliza
 * con el dedo y es un clic con mouse (mueve plata, decisión 2026-12-03). Si es menos,
 * "Sumar pago de $ X": un toque, como el viejo "Pagó uno" (deslizar diez veces cansa).
 */
export function QuickChargeCta({
  plan,
  isPending,
  disabled,
  onConfirm,
  slide: forceSlide = false,
}: {
  plan: QuickChargePlan
  isPending: boolean
  disabled: boolean
  /** Devuelve si el cobro sale; con `false` el deslizable vuelve al principio. */
  onConfirm: () => boolean
  /** Deslizar aunque sea parcial: "No los van a pagar" cierra el turno. */
  slide?: boolean
}) {
  const slide = useSlideRound(isPending)
  if (plan.kind === 'partial' && !forceSlide) {
    return (
      <Button
        type="button"
        onClick={() => onConfirm()}
        disabled={disabled}
        aria-busy={isPending || undefined}
        className="w-full"
      >
        {!isPending && <PlusIcon aria-hidden />}
        {isPending ? 'Procesando…' : plan.label}
      </Button>
    )
  }
  return (
    <SlideToConfirm
      key={slide.round}
      pending={isPending}
      label={plan.label}
      icon={CHARGE_ICON}
      disabled={disabled || plan.kind === 'blocked'}
      onConfirm={() => {
        slide.arm()
        return onConfirm()
      }}
    />
  )
}
