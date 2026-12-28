'use client'

import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { track } from '@vercel/analytics'
import { PauseIcon, PlayIcon } from '@phosphor-icons/react/ssr'
import { useLeadModal } from '../_components/LeadModalProvider'

const WAVE = [6, 12, 5, 14, 9, 4, 11, 13, 6, 9, 14, 7, 10, 4, 12, 8, 5, 10, 13, 6]

const AUDIOS = [
  {
    moment: 'reserva' as const,
    src: '/audios/dueno/reserva.mp3',
    quote:
      '“Yo pensaba que mis clientes no iban a reservar por una página ni locos. Son medio duros con la tecnología. Y nada que ver, aprietan tres botones y listo.”',
  },
  {
    moment: 'caja' as const,
    src: '/audios/dueno/caja.mp3',
    quote:
      '“Yo no tenía idea de cuánta plata hacía el complejo. Cuando lo vi todo junto no lo podía creer.”',
  },
] as const

function AudioCard({
  moment,
  src,
  quote,
  origin,
}: {
  moment: 'reserva' | 'caja'
  src: string
  quote: string
  origin?: 'ig'
}) {
  const audioRef = useRef<HTMLAudioElement>(null)
  const [playing, setPlaying] = useState(false)
  const [seconds, setSeconds] = useState<number | null>(null)

  useEffect(() => {
    const el = audioRef.current
    return () => el?.pause()
  }, [])

  const toggle = () => {
    const el = audioRef.current
    if (!el) return
    if (el.paused) {
      track('complejos_audio_play', {
        momento: moment,
        ...(origin && { origen: origin }),
      })
      void el.play().catch(() => setPlaying(false))
    } else {
      el.pause()
    }
  }

  return (
    <figure className="lp-audio" data-playing={playing ? 'true' : undefined}>
      <div className="lp-audio__ctrl">
        <button
          type="button"
          className="lp-audio__play"
          aria-label={playing ? 'Pausar audio del dueño' : 'Escuchar audio real del dueño'}
          onClick={toggle}
        >
          {playing ? (
            <PauseIcon size={20} weight="fill" aria-hidden />
          ) : (
            <PlayIcon size={20} weight="fill" aria-hidden />
          )}
        </button>
        <div className="lp-audio__wave" aria-hidden>
          {WAVE.map((h, i) => (
            <i key={i} style={{ '--h': h } as CSSProperties} />
          ))}
        </div>
        <span className="lp-audio__time">
          {seconds !== null && Number.isFinite(seconds)
            ? `0:${String(seconds).padStart(2, '0')}`
            : 'Audio'}
        </span>
      </div>

      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        onLoadedMetadata={(e) => setSeconds(Math.round(e.currentTarget.duration))}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
      />

      <blockquote>{quote}</blockquote>
      <cite>Dueño de un complejo con TurnoGol</cite>
    </figure>
  )
}

export function OwnerAudios() {
  const modal = useLeadModal()
  return (
    <div className="pc-audios">
      <p className="pc-audios__hint">
        Escuchá los audios reales de un dueño (si estás sin sonido, los podés leer abajo):
      </p>
      <div className="lp-audios">
        {AUDIOS.map((a) => (
          <AudioCard
            key={a.moment}
            moment={a.moment}
            src={a.src}
            quote={a.quote}
            origin={modal?.draft.origin}
          />
        ))}
      </div>
    </div>
  )
}
