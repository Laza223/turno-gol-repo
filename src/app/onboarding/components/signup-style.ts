/**
 * Piezas visuales del alta (La Previa). Archivo sin `'use client'`: lo usan pasos de
 * cliente y páginas de servidor (resumen, listo).
 */

/** Marco siempre oscuro: los tokens resuelven en oscuro también con el tema claro, y el borde de campo llega a 3:1. */
export const SIGNUP_FRAME_CLASS =
  'signup-frame dark dark-surface relative isolate min-h-dvh overflow-x-clip text-foreground [--input:215.4_16.3%_50%]'

/** Titular de cada pregunta: Archivo negra itálica. */
export const SIGNUP_TITLE_CLASS =
  'font-display text-[28px] font-black italic leading-[1.1] tracking-tight text-balance wrap-anywhere text-white focus:outline-hidden md:text-3xl'

/**
 * Tramo en degradé, SOLO en el final ("¡Tu complejo está online!"): en las preguntas el
 * título va en blanco y el verde queda para lo elegido y el botón. El `padding-right` de
 * `.hero-accent-text` (para la itálica) dejaba un hueco antes del "!".
 */
export const SIGNUP_ACCENT_CLASS = 'hero-accent-text -mr-[0.12em]'

/** Campo de 48 px con el vidrio de ingreso. */
export const SIGNUP_INPUT_CLASS =
  'h-12 md:h-12 bg-white/4 text-base md:text-sm placeholder:text-muted-foreground'

/** Botón principal y secundarios del alta: 48 px. */
export const SIGNUP_BUTTON_CLASS = 'h-12 md:h-12 text-base'

/** Borde de lo que se puede elegir y todavía no está elegido: llega a 3:1 sobre la tarjeta. */
export const SIGNUP_IDLE_CLASS = 'border-white/22 bg-white/3 hover:bg-white/6'

/** Rótulo del progreso ("Paso 2 de 5 · Canchas"): en blanco apagado, no en verde. */
export const SIGNUP_PROGRESS_LABEL_CLASS =
  'text-xs font-semibold uppercase tracking-[0.08em] text-slate-300 tabular-nums'
