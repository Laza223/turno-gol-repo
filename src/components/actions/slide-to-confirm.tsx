'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { ArrowRight, Check, ChevronsRight, Loader2 } from 'lucide-react'
import * as Sentry from '@sentry/nextjs'
import { cn } from '@/lib/utils'
import type { ActionResult } from '@/shared/types/action-result'

/** Diámetro del círculo y aire contra el borde, en px. El círculo es `size-14`. */
const KNOB = 56
const INSET = 3
/** Qué fracción del recorrido hay que arrastrar para que cuente. */
const THRESHOLD = 0.85
const HINT_MS = 2400
const DEFAULT_DETAIL = 'Deslizá para confirmar'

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
  const [hint, setHint] = useState(false)
  const [nudge, setNudge] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [trackWidth, setTrackWidth] = useState(0)
  const hintId = useId()
  const t = TONES[tone]

  const max = Math.max(0, trackWidth - KNOB - INSET * 2)
  const locked = disabled || status !== 'idle'

  function setOffset(value: number) {
    offsetRef.current = value
    setOffsetState(value)
  }

  useEffect(() => {
    const track = trackRef.current
    if (!track) return
    const observer = new ResizeObserver(() => setTrackWidth(track.clientWidth))
    observer.observe(track)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!hint) return
    const timer = window.setTimeout(() => setHint(false), HINT_MS)
    return () => window.clearTimeout(timer)
  }, [hint, nudge])

  function showHint() {
    setHint(true)
    setNudge((n) => n + 1)
  }

  async function confirm() {
    if (locked) return
    // Con mouse no hay recorrido: el círculo se queda en su lugar y el texto a la vista.
    if (!hasFinePointer()) setOffset(max)
    setStatus('pending')
    setHint(false)
    setError(null)
    let failure: string | null | undefined
    try {
      const res = await onConfirm()
      if (res === false) failure = null
      else if (typeof res === 'object' && res.success === false) failure = res.error
    } catch (err) {
      // El texto no manda a reintentar a ciegas: si lo que se perdió fue la respuesta, la acción
      // pudo haberse hecho igual (mismo criterio que `useConfirmAction`).
      Sentry.captureException(err)
      failure = 'No pudimos confirmar si se hizo. Revisá antes de volver a intentar.'
    }
    if (failure === undefined) {
      setStatus('done')
      return
    }
    setStatus('idle')
    setOffset(0)
    setError(failure)
  }

  const nudging = nudge > 0 && hint && offset === 0 && !dragging
  // Hecho por dentro pero todavía corriendo afuera: no se muestra el tilde antes de saber si salió.
  const busy = status === 'pending' || (status === 'done' && pending)
  const title = hint ? 'Arrastrá hasta el final' : busy ? 'Procesando…' : label
  const secondLine = detail ?? DEFAULT_DETAIL

  return (
    <div className={className}>
      <button
        ref={trackRef}
        type="button"
        disabled={disabled}
        aria-disabled={locked || undefined}
        aria-busy={busy || undefined}
        // Lo que se lee es lo que se ve: "Procesando…" o la ayuda mientras están, si no el rótulo.
        aria-label={busy || hint ? title : detail ? `${label} ${detail}` : label}
        aria-describedby={describedBy ? `${hintId} ${describedBy}` : hintId}
        onPointerDown={() => {
          sawPointer.current = true
        }}
        onClick={(event) => {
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
        }}
        className={cn(
          'group relative flex h-16 w-full items-center overflow-hidden rounded-full border-[1.5px] text-left select-none',
          'focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
          'disabled:cursor-not-allowed disabled:opacity-50',
          // Con mouse: la píldora de 40 px de los botones del panel, centrada.
          'pointer-fine:h-10 pointer-fine:cursor-pointer pointer-fine:justify-center pointer-fine:gap-2 pointer-fine:px-1 pointer-fine:transition-colors',
          t.track,
        )}
      >
        <span
          aria-hidden
          className={cn(
            'absolute inset-y-0 left-0 rounded-full pointer-fine:hidden',
            t.fill,
            !dragging && 'transition-[width] duration-300',
          )}
          style={{ width: offset > 0 ? offset + KNOB + INSET * 2 : 0 }}
        />
        <span
          key={nudge}
          aria-hidden
          onPointerDown={(event) => {
            // Con mouse no hay arrastre: el clic del botón confirma.
            skipClick.current = false
            if (locked || event.pointerType === 'mouse') return
            event.currentTarget.setPointerCapture(event.pointerId)
            drag.current = { startX: event.clientX, moved: false }
            setDragging(true)
          }}
          onPointerMove={(event) => {
            const current = drag.current
            if (!current) return
            const delta = event.clientX - current.startX
            if (Math.abs(delta) > 6) current.moved = true
            setOffset(Math.min(max, Math.max(0, delta)))
          }}
          onPointerUp={() => {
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
          }}
          onPointerCancel={() => {
            drag.current = null
            setDragging(false)
            setOffset(0)
          }}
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
          {busy ? (
            <Loader2 className="size-6 animate-spin" />
          ) : status === 'done' ? (
            <Check className="size-7" strokeWidth={2.75} />
          ) : (
            <>
              <ArrowRight className="size-6 pointer-fine:hidden" strokeWidth={2.5} />
              <span className="hidden pointer-fine:contents">
                {icon ?? <ArrowRight className="size-4.5" strokeWidth={2.5} />}
              </span>
            </>
          )}
        </span>
        <span
          aria-hidden
          className={cn(
            'pointer-events-none relative mx-3.5 flex min-w-0 flex-1 flex-col leading-tight transition-opacity',
            'pointer-fine:mx-0 pointer-fine:mr-3 pointer-fine:flex-none pointer-fine:flex-row pointer-fine:items-baseline pointer-fine:gap-1.5',
            t.text,
          )}
          style={{ opacity: Math.max(0.15, 1 - offset / Math.max(1, max * 0.7)) }}
        >
          <span className="truncate text-base font-bold pointer-fine:text-sm pointer-fine:font-semibold">
            {title}
          </span>
          {/* El espacio no ocupa lugar (columna flex), pero separa las dos líneas en el texto: sin
              él, "Cobrar $ 30.000al Equipo 2" no coincide con el nombre accesible. */}{' '}
          {!hint && status === 'idle' ? (
            <span
              className={cn(
                'truncate text-[13px] font-semibold',
                t.detail,
                // "Deslizá para confirmar" no tiene sentido con mouse; un detalle propio sí se lee.
                detail === undefined && 'pointer-fine:hidden',
              )}
            >
              {secondLine}
            </span>
          ) : null}
        </span>
        <ChevronsRight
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
      {error ? (
        <p role="alert" className="mt-2 text-[13px] text-red-700 dark:text-red-300">
          {error}
        </p>
      ) : null}
    </div>
  )
}
