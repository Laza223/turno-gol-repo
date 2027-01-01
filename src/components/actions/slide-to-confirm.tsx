'use client'

import { useEffect, useId, useRef, useState } from 'react'
import {
  ArrowRightIcon,
  CaretDoubleRightIcon,
  CheckIcon,
  SpinnerGapIcon,
} from '@phosphor-icons/react/ssr'
import { captureClientException } from '@/lib/sentry-client'
import { cn } from '@/lib/utils'
import type { ActionResult } from '@/shared/types/action-result'

/** Diámetro del círculo y aire contra el borde, en px. El círculo es `size-14`. */
const KNOB = 56
const INSET = 3
/** Qué fracción del recorrido hay que arrastrar para que cuente. */
const THRESHOLD = 0.85
const HINT_MS = 2400
const DEFAULT_DETAIL = 'Deslizá para confirmar'

/** El texto de un envío cuya respuesta no llegó: la acción pudo haberse hecho igual. */
export const CONFIRM_UNKNOWN_ERROR =
  'No pudimos confirmar si se hizo. Revisá antes de volver a intentar.'

type Tone = 'primary' | 'danger'

/**
 * Cada tono en sus dos formas: deslizable en el teléfono y botón de un clic con mouse
 * (`pointer-fine`, decisión 2026-12-03: "con el mouse no se aprieta sin querer").
 */
const TONES: Record<
  Tone,
  { track: string; knob: string; fill: string; text: string; detail: string; chevron: string }
> = {
  primary: {
    track:
      'border-foreground/30 bg-card pointer-fine:border-transparent pointer-fine:bg-primary pointer-fine:hover:bg-primary/90',
    knob: 'bg-primary text-primary-foreground pointer-fine:bg-primary-foreground pointer-fine:text-primary',
    fill: 'bg-primary/15',
    text: 'text-foreground pointer-fine:text-primary-foreground',
    detail: 'text-muted-foreground pointer-fine:text-primary-foreground',
    chevron: 'text-foreground/30',
  },
  // red-700 / red-300 y no `text-destructive`: el token no llega a AA sobre la superficie oscura.
  // Con mouse es el contorno rojo de lo peligroso, con el ícono suelto (sin círculo).
  danger: {
    track:
      'border-destructive/40 bg-red-50 dark:bg-red-500/10 pointer-fine:border-destructive pointer-fine:bg-card pointer-fine:hover:bg-red-50 dark:pointer-fine:hover:bg-red-500/10',
    knob: 'bg-destructive text-destructive-foreground pointer-fine:size-5 pointer-fine:bg-transparent pointer-fine:text-red-700 dark:pointer-fine:text-red-300',
    fill: 'bg-destructive/15',
    text: 'text-red-700 dark:text-red-300',
    detail: 'text-red-700 dark:text-red-300',
    chevron: 'text-destructive/50',
  },
}

/** `false` o `{ success: false }` = la acción falló: el círculo vuelve al principio. */
export type SlideConfirmResult = ActionResult | boolean | void

/** Con mouse el gesto es un clic: se mira al tocar, no al pintar (en SSR no hay `matchMedia`). */
function hasFinePointer(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(pointer: fine)').matches
}

/** Corre la acción y dice cómo salió: `undefined` = salió; `null` = falló sin texto; un texto = el error. */
async function runConfirm(
  onConfirm: () => Promise<SlideConfirmResult> | SlideConfirmResult,
): Promise<string | null | undefined> {
  try {
    const res = await onConfirm()
    if (res === false) return null
    if (typeof res === 'object' && res.success === false) return res.error
    return undefined
  } catch (err) {
    // El texto no manda a reintentar a ciegas: si lo que se perdió fue la respuesta, la acción
    // pudo haberse hecho igual (mismo criterio que `useConfirmAction`).
    captureClientException(err)
    return CONFIRM_UNKNOWN_ERROR
  }
}

/** El ancho del riel, para saber cuánto recorre el círculo. */
function useTrackWidth(trackRef: React.RefObject<HTMLButtonElement | null>): number {
  const [trackWidth, setTrackWidth] = useState(0)
  useEffect(() => {
    const track = trackRef.current
    if (!track) return
    const observer = new ResizeObserver(() => setTrackWidth(track.clientWidth))
    observer.observe(track)
    return () => observer.disconnect()
  }, [trackRef])
  return trackWidth
}

/** "Arrastrá hasta el final": se muestra un rato y cada toque nuevo reinicia la cuenta y el amague. */
function useHint() {
  const [hint, setHint] = useState(false)
  const [nudge, setNudge] = useState(0)
  useEffect(() => {
    if (!hint) return
    const timer = window.setTimeout(() => setHint(false), HINT_MS)
    return () => window.clearTimeout(timer)
  }, [hint, nudge])
  function showHint() {
    setHint(true)
    setNudge((n) => n + 1)
  }
  return { hint, nudge, showHint, hideHint: () => setHint(false) }
}

/**
 * El gesto entero: arrastrar el círculo, el toque que solo muestra la ayuda, el clic con mouse,
 * Enter y el doble toque de un lector de pantalla. Si la acción falla, el círculo vuelve al principio.
 */
function useSlideGesture({
  onConfirm,
  disabled,
}: {
  onConfirm: () => Promise<SlideConfirmResult> | SlideConfirmResult
  disabled: boolean
}) {
  const trackRef = useRef<HTMLButtonElement>(null)
  const drag = useRef<{ startX: number; moved: boolean } | null>(null)
  const offsetRef = useRef(0)
  /** El click que el navegador dispara al soltar un arrastre no es un toque: no muestra la ayuda. */
  const skipClick = useRef(false)
  /** Hubo un `pointerdown` real antes del click (dedo o mouse); sin él, el click es de un lector. */
  const sawPointer = useRef(false)
  const [offset, setOffsetState] = useState(0)
  const [dragging, setDragging] = useState(false)
  const [status, setStatus] = useState<'idle' | 'pending' | 'done'>('idle')
  const [error, setError] = useState<string | null>(null)
  const { hint, nudge, showHint, hideHint } = useHint()
  const max = Math.max(0, useTrackWidth(trackRef) - KNOB - INSET * 2)
  const locked = disabled || status !== 'idle'

  function setOffset(value: number) {
    offsetRef.current = value
    setOffsetState(value)
  }

  async function confirm() {
    if (locked) return
    // Con mouse no hay recorrido: el círculo se queda en su lugar y el texto a la vista.
    if (!hasFinePointer()) setOffset(max)
    setStatus('pending')
    hideHint()
    setError(null)
    const failure = await runConfirm(onConfirm)
    if (failure === undefined) {
      setStatus('done')
      return
    }
    setStatus('idle')
    setOffset(0)
    setError(failure)
  }

  const trackHandlers = {
    onPointerDown: () => {
      sawPointer.current = true
      // Un toque nuevo empieza de cero: si el arrastre anterior no terminó en click (el navegador
      // no siempre lo dispara), el salteo quedaba pegado y el primer toque no mostraba la ayuda.
      skipClick.current = false
    },
    onClick: (event: React.MouseEvent<HTMLButtonElement>) => {
      const pointer = sawPointer.current
      sawPointer.current = false
      if (locked) return
      // `detail` es 0 cuando el click no viene de un puntero (teclado). Un click sin `pointerdown`
      // antes es de un lector de pantalla (VoiceOver o TalkBack con doble toque): también confirma,
      // porque esa persona no puede arrastrar. Con mouse, un clic confirma.
      if (event.detail === 0 || !pointer || hasFinePointer()) {
        skipClick.current = false
        void confirm()
        return
      }
      if (skipClick.current) {
        skipClick.current = false
        return
      }
      showHint()
    },
  }

  const knobHandlers = {
    onPointerDown: (event: React.PointerEvent<HTMLSpanElement>) => {
      // Con mouse no hay arrastre: el clic del botón confirma.
      skipClick.current = false
      if (locked || event.pointerType === 'mouse') return
      event.currentTarget.setPointerCapture(event.pointerId)
      drag.current = { startX: event.clientX, moved: false }
      setDragging(true)
    },
    onPointerMove: (event: React.PointerEvent<HTMLSpanElement>) => {
      const current = drag.current
      if (!current) return
      const delta = event.clientX - current.startX
      if (Math.abs(delta) > 6) current.moved = true
      setOffset(Math.min(max, Math.max(0, delta)))
    },
    onPointerUp: () => {
      const current = drag.current
      if (!current) return
      drag.current = null
      setDragging(false)
      skipClick.current = current.moved
      if (max > 0 && offsetRef.current >= max * THRESHOLD) {
        void confirm()
        return
      }
      setOffset(0)
      if (current.moved) showHint()
    },
    onPointerCancel: () => {
      drag.current = null
      setDragging(false)
      setOffset(0)
    },
  }

  return {
    trackRef,
    offset,
    dragging,
    status,
    error,
    hint,
    nudge,
    max,
    locked,
    trackHandlers,
    knobHandlers,
  }
}

/** Lo que lleva el círculo: girando mientras corre, el tilde al terminar, si no la flecha o el ícono. */
function KnobIcon({ busy, done, icon }: { busy: boolean; done: boolean; icon?: React.ReactNode }) {
  if (busy) return <SpinnerGapIcon className="size-6 animate-spin" />
  if (done) return <CheckIcon className="size-7" />
  return (
    <>
      <ArrowRightIcon className="size-6 pointer-fine:hidden" />
      <span className="hidden pointer-fine:contents">
        {icon ?? <ArrowRightIcon className="size-4.5" />}
      </span>
    </>
  )
}

/** Lo que dice el botón y lo que lee un lector de pantalla: lo mismo que se ve. */
function slideLabels({
  label,
  detail,
  hint,
  busy,
}: {
  label: string
  detail?: string
  hint: boolean
  busy: boolean
}): { title: string; ariaLabel: string } {
  if (hint) return { title: 'Arrastrá hasta el final', ariaLabel: 'Arrastrá hasta el final' }
  if (busy) return { title: 'Procesando…', ariaLabel: 'Procesando…' }
  return { title: label, ariaLabel: detail ? `${label} ${detail}` : label }
}

/** El tinte que sigue al círculo mientras se arrastra (en el teléfono). */
function SlideFill({
  offset,
  dragging,
  className,
}: {
  offset: number
  dragging: boolean
  className: string
}) {
  return (
    <span
      aria-hidden
      className={cn(
        'absolute inset-y-0 left-0 rounded-full pointer-fine:hidden',
        className,
        !dragging && 'transition-[width] duration-300',
      )}
      style={{ width: offset > 0 ? offset + KNOB + INSET * 2 : 0 }}
    />
  )
}

/** El rótulo y la segunda línea; se desvanecen a medida que el círculo avanza. */
function SlideText({
  title,
  detail,
  showDetail,
  opacity,
  textClassName,
  detailClassName,
}: {
  title: string
  detail?: string
  showDetail: boolean
  opacity: number
  textClassName: string
  detailClassName: string
}) {
  return (
    <span
      aria-hidden
      className={cn(
        'pointer-events-none relative mx-3.5 flex min-w-0 flex-1 flex-col leading-tight transition-opacity',
        'pointer-fine:mx-0 pointer-fine:mr-3 pointer-fine:flex-none pointer-fine:flex-row pointer-fine:items-baseline pointer-fine:gap-1.5',
        textClassName,
      )}
      style={{ opacity }}
    >
      <span className="truncate text-base font-bold pointer-fine:text-sm pointer-fine:font-semibold">
        {title}
      </span>
      {/* El espacio no ocupa lugar (columna flex), pero separa las dos líneas en el texto: sin
          él, "Cobrar $ 30.000al Equipo 2" no coincide con el nombre accesible. */}{' '}
      {showDetail ? (
        <span
          className={cn(
            'truncate text-[13px] font-semibold',
            detailClassName,
            // "Deslizá para confirmar" no tiene sentido con mouse; un detalle propio sí se lee.
            detail === undefined && 'pointer-fine:hidden',
          )}
        >
          {detail ?? DEFAULT_DETAIL}
        </span>
      ) : null}
    </span>
  )
}

function SlideError({ error }: { error: string | null }) {
  if (!error) return null
  return (
    <p role="alert" className="mt-2 text-[13px] text-red-700 dark:text-red-300">
      {error}
    </p>
  )
}

/**
 * Lo que mueve plata o no tiene vuelta atrás se confirma deslizando (rediseño de botones
 * 2026-12-02): cobrar, cancelar un turno, borrar. Arrastrar el círculo hasta el final es un gesto
 * que no se hace sin querer, así que reemplaza al "¿Estás seguro?".
 *
 * - Con el dedo: se arrastra el círculo. Un toque solo no confirma: el círculo amaga y el texto
 *   dice "Arrastrá hasta el final".
 * - Con mouse (`pointer: fine`): es un botón de un clic, verde con el ícono en un círculo (rojo en
 *   contorno si es peligroso). El mismo elemento cambia de forma por CSS, sin esperar a hidratar.
 * - Con el teclado o un lector de pantalla: es un botón; Enter o Espacio confirman (quien llegó
 *   con Tab ya lo eligió a propósito).
 * - Si la acción falla (devuelve `false`, `{ success: false }` o lanza), el círculo vuelve al
 *   principio. Un `{ success: false, error }` se muestra debajo; con `false` el error lo muestra
 *   quien llama.
 */
export function SlideToConfirm({
  label,
  detail,
  icon,
  onConfirm,
  disabled = false,
  tone = 'primary',
  pending = false,
  className,
  'aria-describedby': describedBy,
}: {
  /** Dice el efecto, y el monto si mueve plata: "Cobrar $ 12.500", no "Confirmar". */
  label: string
  /**
   * Segunda línea, más chica ("y dar por jugado"). Sin ella, en el teléfono dice "Deslizá para
   * confirmar" y con mouse no hay segunda línea.
   */
  detail?: string
  /** El ícono del botón con mouse (en el teléfono el círculo lleva la flecha). */
  icon?: React.ReactNode
  onConfirm: () => Promise<SlideConfirmResult> | SlideConfirmResult
  disabled?: boolean
  tone?: Tone
  /**
   * La acción sigue corriendo afuera (un cobro en una transición: `onConfirm` vuelve enseguida).
   * Solo cuenta para el deslizable que se usó: muestra "Procesando…" en vez del tilde de hecho,
   * que recién aparece cuando termina. Los que no se tocaron no cambian.
   */
  pending?: boolean
  className?: string
  /** Un texto de al lado que explica qué pasa después ("Confirmás el pago en Mercado Pago."). */
  'aria-describedby'?: string
}) {
  const {
    trackRef,
    offset,
    dragging,
    status,
    error,
    hint,
    nudge,
    max,
    locked,
    trackHandlers,
    knobHandlers,
  } = useSlideGesture({ onConfirm, disabled })
  const hintId = useId()
  const t = TONES[tone]

  const nudging = nudge > 0 && hint && offset === 0 && !dragging
  // Hecho por dentro pero todavía corriendo afuera: no se muestra el tilde antes de saber si salió.
  const busy = status === 'pending' || (status === 'done' && pending)
  const { title, ariaLabel } = slideLabels({ label, detail, hint, busy })

  return (
    <div className={className}>
      <button
        ref={trackRef}
        type="button"
        disabled={disabled}
        aria-disabled={locked || undefined}
        aria-busy={busy || undefined}
        // Lo que se lee es lo que se ve: "Procesando…" o la ayuda mientras están, si no el rótulo.
        aria-label={ariaLabel}
        aria-describedby={describedBy ? `${hintId} ${describedBy}` : hintId}
        {...trackHandlers}
        className={cn(
          'group relative flex h-16 w-full items-center overflow-hidden rounded-full border-[1.5px] text-left select-none',
          'focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
          'disabled:cursor-not-allowed disabled:opacity-50',
          // Con mouse: la píldora de 40 px de los botones del panel, centrada.
          'pointer-fine:h-10 pointer-fine:cursor-pointer pointer-fine:justify-center pointer-fine:gap-2 pointer-fine:px-1 pointer-fine:transition-colors',
          t.track,
        )}
      >
        <SlideFill offset={offset} dragging={dragging} className={t.fill} />
        <span
          key={nudge}
          aria-hidden
          // Quien necesite saber dónde quedó el círculo (la reserva confirmada lo hace volar
          // desde acá hasta su gota) lo busca por esta marca.
          data-slide-knob=""
          {...knobHandlers}
          className={cn(
            // `touch-pan-y`: el arrastre horizontal es nuestro y el vertical sigue scrolleando la página.
            'relative z-10 ml-[3px] grid size-14 shrink-0 touch-pan-y place-items-center rounded-full shadow-md',
            'pointer-fine:ml-0 pointer-fine:size-8 pointer-fine:shadow-none',
            t.knob,
            locked
              ? 'cursor-default'
              : 'cursor-grab active:cursor-grabbing pointer-fine:cursor-pointer',
            !dragging && 'transition-[translate] duration-300 ease-out',
            nudging && 'slide-confirm-nudge',
          )}
          style={{ translate: `${offset}px 0` }}
        >
          <KnobIcon busy={busy} done={status === 'done'} icon={icon} />
        </span>
        <SlideText
          title={title}
          detail={detail}
          showDetail={!hint && status === 'idle'}
          opacity={Math.max(0.15, 1 - offset / Math.max(1, max * 0.7))}
          textClassName={t.text}
          detailClassName={t.detail}
        />
        <CaretDoubleRightIcon
          aria-hidden
          className={cn(
            'relative mr-4 size-5 shrink-0 transition-opacity pointer-fine:hidden',
            t.chevron,
          )}
          style={{ opacity: offset > 0 ? 0 : 1 }}
        />
      </button>
      <span id={hintId} className="sr-only">
        Deslizá el círculo hasta el final o apretá Enter.
      </span>
      <SlideError error={error} />
    </div>
  )
}
