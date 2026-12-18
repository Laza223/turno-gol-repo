'use client'

import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
} from 'react'
import { track } from '@vercel/analytics'
import { ArrowRightIcon, PauseIcon, PlayIcon, UserIcon } from '@phosphor-icons/react/ssr'
import type { LeadDraft } from '@/modules/leads/lead.schema'
import { Mascot, type MascotState } from './Mascot'
import { stopGuide, type GuideLine } from './guide-player'
import { useGuideLine, useGuideVoice } from './guide-voice'

/* ───────── Fechas ───────── */

const MONTHS = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
]

export const monthShort = (d: Date) => MONTHS[d.getMonth()]?.slice(0, 3) ?? ''
export const monthName = (d: Date) => MONTHS[d.getMonth()] ?? ''

const noop = () => () => {}

/**
 * Hoy, al mediodía y en la hora del celular. `null` en el servidor y durante la hidratación: las
 * fechas se dibujan recién en el navegador, así el HTML del servidor no dice otro día.
 */
export function useToday(): Date | null {
  const key = useSyncExternalStore(
    noop,
    () => new Date().toDateString(),
    () => null,
  )
  if (!key) return null
  const today = new Date(key)
  today.setHours(12, 0, 0, 0)
  return today
}

export function addDays(date: Date, days: number): Date {
  const next = new Date(date)
  next.setDate(next.getDate() + days)
  return next
}

/** El próximo día de la semana `day` (0 domingo), sin contar hoy. */
export function nextWeekday(today: Date, day: number): Date {
  return addDays(today, (day - today.getDay() + 7) % 7 || 7)
}

/** "21:00" a partir de una hora que puede pasar de 23 (la madrugada sigue en 24, 25…). */
export const clock = (h: number) => `${String(h % 24).padStart(2, '0')}:00`

/** "a las 9", "a la 1 de la mañana": la hora como la escribe un jugador en un WhatsApp. */
export function saidHour(h: number): string {
  if (h >= 24 || h <= 4) {
    const late = h % 24
    if (late === 0) return 'a las 12 de la noche'
    return late === 1 ? 'a la 1 de la mañana' : `a las ${late} de la mañana`
  }
  if (h === 13) return 'a la 1'
  return h > 13 ? `a las ${h - 12}` : `a las ${h}`
}

/* ───────── Piezas ───────── */

export function Talk({
  state,
  line,
  size = 92,
  children,
}: {
  state: MascotState
  line?: GuideLine
  size?: number
  children: ReactNode
}) {
  const { on } = useGuideVoice()
  const speaking = useGuideLine(line)
  // Con la voz prendida, la boca se mueve solo mientras suena la frase.
  const shown: MascotState = on && state === 'habla' && !speaking ? 'reposo' : state
  return (
    <div className="xp-talk">
      <Mascot state={speaking && state === 'reposo' ? 'habla' : shown} size={size} />
      <p className="xp-bubble" aria-live="polite">
        {children}
      </p>
    </div>
  )
}

export function GoButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className="xp-btn xp-btn--go" onClick={onClick}>
      {children}
      <ArrowRightIcon aria-hidden size={20} />
    </button>
  )
}

export function Sign({ name }: { name?: string }) {
  return (
    <div className="xp-sign" data-empty={name ? undefined : 'true'}>
      {name ?? 'Tu complejo'}
    </div>
  )
}

export function courtColumns(draft: LeadDraft): number {
  if (!draft.courts) return 2
  return Math.min(draft.courts === '8+' ? 8 : Number(draft.courts), 4)
}

export type Slot = { kind: 'libre' | 'fijo' | 'turno'; name?: string }

const SLOT_LABEL: Record<Slot['kind'], string> = { libre: '', fijo: 'Fijo', turno: 'Pagó' }

/** Grilla decorativa: lo que importa lo dice el globo del personaje. */
export function Grid({
  cols,
  hours,
  slot = () => ({ kind: 'libre' }),
  style,
}: {
  cols: number
  hours: number[]
  slot?: (col: number, row: number) => Slot
  style?: CSSProperties
}) {
  return (
    <div className="xp-grid" aria-hidden style={{ '--cols': cols, ...style } as CSSProperties}>
      <span />
      {Array.from({ length: cols }, (_, c) => (
        <span key={c} className="xp-grid__head">
          Cancha {c + 1}
        </span>
      ))}
      {hours.map((h, r) => [
        <span key={`h${h}`} className="xp-grid__hour">
          {clock(h)}
        </span>,
        ...Array.from({ length: cols }, (_, c) => {
          const s = slot(c, r)
          return (
            <span
              key={`${h}-${c}`}
              className="xp-slot"
              data-kind={s.kind}
              style={{ '--d': r + c * 2 } as CSSProperties}
            >
              {s.name}
              {s.kind !== 'libre' && <small>{SLOT_LABEL[s.kind]}</small>}
            </span>
          )
        }),
      ])}
    </div>
  )
}

export function Notebook() {
  return (
    <div className="xp-paper" aria-hidden>
      Martes
      <br />
      20 hs <s>Los Pibes</s> Fede <em>(fijo?)</em>
      <br />
      21 hs La 12 · pagó la mitad
      <br />
      22 hs <s>Martín</s> <s>Nico</s> libre
      <br />
      <span className="xp-paper__q">¿quién debe?</span>
      <br />
      Miércoles
      <br />
      19 hs Veteranos · fijo
      <br />
      cantina 6 gaseosas, 2 fiadas
    </div>
  )
}

/**
 * Audios reales de un dueño que usa TurnoGol, sin su nombre ni el de su complejo (así lo pidió).
 * Van en `public/audios/dueno/`.
 * Sin audio se ve solo el texto: no se muestra un botón de reproducir que no reproduce nada.
 */
const OWNER_AUDIO: Record<'reserva' | 'caja', string | undefined> = {
  reserva: undefined,
  caja: undefined,
}

const WAVE = [6, 12, 4, 14, 9, 3, 11, 13, 5, 8, 14, 6, 10, 3, 12, 7, 4, 9, 13, 5, 8, 3]

export function OwnerVoice({
  moment,
  delay,
  children,
}: {
  moment: keyof typeof OWNER_AUDIO
  /** Segundos que espera para aparecer, para entrar después de lo que lo motiva. */
  delay?: number
  children: ReactNode
}) {
  const src = OWNER_AUDIO[moment]
  const audio = useRef<HTMLAudioElement>(null)
  const [playing, setPlaying] = useState(false)
  const [seconds, setSeconds] = useState<number | null>(null)
  useEffect(() => {
    const el = audio.current
    return () => el?.pause()
  }, [])
  const toggle = () => {
    const el = audio.current
    if (!el) return
    if (el.paused) {
      stopGuide()
      track('experiencia_testimonio_play', { momento: moment })
      void el.play().catch(() => setPlaying(false))
    } else el.pause()
  }
  return (
    <figure
      className="xp-voice"
      data-playing={playing ? 'true' : undefined}
      style={delay === undefined ? undefined : ({ '--w': `${delay}s` } as CSSProperties)}
    >
      {src ? (
        <button
          type="button"
          className="xp-voice__av xp-voice__play"
          aria-label={playing ? 'Pausar el audio del dueño' : 'Escuchar el audio del dueño'}
          onClick={toggle}
        >
          {playing ? <PauseIcon aria-hidden size={18} /> : <PlayIcon aria-hidden size={18} />}
        </button>
      ) : (
        <span className="xp-voice__av" aria-hidden>
          <UserIcon size={20} />
        </span>
      )}
      {src && (
        // Nunca arranca solo: lo reproduce el dueño con el botón. Solo baja la duración al cargar.
        <audio
          ref={audio}
          src={src}
          preload="metadata"
          onLoadedMetadata={(e) => setSeconds(Math.round(e.currentTarget.duration))}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => setPlaying(false)}
        />
      )}
      <div>
        <div className="xp-voice__row">
          <div className="xp-voice__wave" aria-hidden>
            {WAVE.map((h, i) => (
              <i key={i} style={{ '--h': h } as CSSProperties} />
            ))}
          </div>
          {seconds !== null && Number.isFinite(seconds) && (
            <span className="xp-voice__time" aria-hidden>
              {`0:${String(seconds).padStart(2, '0')}`}
            </span>
          )}
        </div>
        {/* Con audio, el texto queda solo para lectores de pantalla: en pantalla sobra. */}
        <blockquote className={src ? 'sr-only' : undefined}>
          <p>{children}</p>
        </blockquote>
        <cite>Dueño de un complejo con TurnoGol</cite>
      </div>
    </figure>
  )
}
