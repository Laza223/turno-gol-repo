'use client'

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { track } from '@vercel/analytics'
import { ArrowRightIcon, PauseIcon, PlayIcon, UserIcon } from '@phosphor-icons/react/ssr'
import { Mascot, type MascotState } from './Mascot'
import { stopGuide, type GuideLine } from './guide-player'
import { useGuideLine, useGuideVoice } from './guide-voice'
import { clock, type Slot } from './escena-datos'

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

const SLOT_LABEL: Record<Slot['kind'], string> = { libre: '', fijo: 'Fijo', turno: 'Pagó' }

/** Grilla decorativa: lo que importa lo dice el globo del personaje. */
export function Grid({
  cols,
  hours,
  slot = () => ({ kind: 'libre' }),
}: {
  cols: number
  hours: number[]
  slot?: (col: number, row: number) => Slot
}) {
  return (
    <div className="xp-grid" aria-hidden style={{ '--cols': cols } as CSSProperties}>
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
 * Van en `public/audios/dueno/` con nombres neutros y sin metadatos que lo identifiquen.
 * Sin audio se ve solo el texto: no se muestra un botón de reproducir que no reproduce nada.
 */
const OWNER_AUDIO: Record<'reserva' | 'caja', string | undefined> = {
  reserva: '/audios/dueno/reserva.mp3',
  caja: '/audios/dueno/caja.mp3',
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
        {/* El texto queda a la vista aunque haya audio: muchos lo miran sin sonido. */}
        <blockquote>
          <p>{children}</p>
        </blockquote>
        <cite>Dueño de un complejo con TurnoGol</cite>
      </div>
    </figure>
  )
}
