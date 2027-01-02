'use client'

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import Image from 'next/image'
import { ClockCounterClockwiseIcon, PauseIcon, PlayIcon } from '@phosphor-icons/react/ssr'
import { buttonVariants } from '@/components/ui/button'
import { useMediaQuery } from '@/hooks/use-client-value'
import { cn } from '@/lib/utils'
import { BrandLogo } from './BrandLogo'

const VIDEO = '/cam/partido.mp4'
const POSTER = '/cam/partido.webp'
/** El reloj arranca con el partido empezado, como cuando alguien abre el link y busca su jugada. */
const CLOCK_START = 14 * 60 + 6
const MATCH_SECONDS = 60 * 60
/** Lo que deja el producto: una jugada dura hasta un minuto. */
const MAX_CLIP_SECONDS = 60
const REWIND_SECONDS = 10

type Phase =
  | { kind: 'watching' }
  | { kind: 'cutting'; from: number }
  | { kind: 'ready'; from: number; seconds: number }

const formatClock = (total: number) => {
  const whole = Math.max(0, Math.floor(total))
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
}

/** Dónde cae un momento del reloj adentro del video, que se repite. */
const toVideoTime = (clock: number, duration: number) =>
  (((clock - CLOCK_START) % duration) + duration) % duration

const prefersLessData = () =>
  (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true

/**
 * La demo de las portadas de `/cam` y `/replay`: el partido corre de fondo, se toca el botón rojo,
 * se vuelve a tocar y queda la jugada cortada de verdad (el mismo tramo del video, en vertical y
 * con la marca). Nada sale del navegador.
 *
 * La foto fija se pinta primero y el video entra encima cuando ya puede andar. Con "reducir
 * movimiento" o ahorro de datos no arranca solo: lo prende quien toca reproducir o el botón rojo.
 */
export function ClipDemo({ children, readyTitle }: { children: ReactNode; readyTitle: string }) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const recordRef = useRef<HTMLButtonElement>(null)
  const againRef = useRef<HTMLButtonElement>(null)
  /** Reloj del partido menos el tiempo del video: crece cada vez que el video da la vuelta. */
  const offsetRef = useRef(CLOCK_START)
  const lastTimeRef = useRef(0)
  const wantsPlayRef = useRef(false)

  const [phase, setPhase] = useState<Phase>({ kind: 'watching' })
  const [clock, setClock] = useState(CLOCK_START)
  const [playing, setPlaying] = useState(false)
  const [visible, setVisible] = useState(false)
  /** El video no cargó: queda la foto y se va la barra, que sin video no haría nada. */
  const [broken, setBroken] = useState(false)
  const resultId = useId()
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)', true)

  const play = useCallback(() => {
    const video = videoRef.current
    if (!video) return
    wantsPlayRef.current = true
    // React no escribe `muted` en el HTML del servidor y sin eso iOS no deja arrancar solo.
    video.muted = true
    // Con ahorro de batería el navegador lo rechaza: queda la foto y el botón de reproducir.
    video.play().catch(() => undefined)
  }, [])

  const pause = useCallback(() => {
    wantsPlayRef.current = false
    videoRef.current?.pause()
  }, [])

  // Arranca solo, y se frena cuando la portada sale de la pantalla.
  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    wantsPlayRef.current = !reducedMotion && !prefersLessData()
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) video.pause()
      else if (wantsPlayRef.current) play()
    })
    observer.observe(video)
    return () => observer.disconnect()
  }, [play, reducedMotion])

  // El botón que se tocó desaparece al cortar: el foco pasa al que lo reemplaza.
  const ready = phase.kind === 'ready'
  useEffect(() => {
    if (ready) againRef.current?.focus({ preventScroll: true })
  }, [ready])

  const finish = (from: number, now: number) => {
    pause()
    const seconds = Math.min(MAX_CLIP_SECONDS, Math.max(1, Math.floor(now - from)))
    setPhase({ kind: 'ready', from, seconds })
  }

  const readClock = () => offsetRef.current + (videoRef.current?.currentTime ?? 0)

  const onTimeUpdate = () => {
    const video = videoRef.current
    if (!video) return
    if (video.currentTime < lastTimeRef.current - 1) offsetRef.current += video.duration
    lastTimeRef.current = video.currentTime
    const now = readClock()
    setClock(now)
    if (phase.kind === 'cutting' && now - phase.from >= MAX_CLIP_SECONDS) finish(phase.from, now)
  }

  const rewind = () => {
    const video = videoRef.current
    if (!video || !Number.isFinite(video.duration)) return
    const target = readClock() - REWIND_SECONDS
    const time = toVideoTime(target, video.duration)
    offsetRef.current = target - time
    lastTimeRef.current = time
    video.currentTime = time
    setClock(target)
  }

  const onRecord = () => {
    if (phase.kind === 'cutting') return finish(phase.from, readClock())
    play()
    setPhase({ kind: 'cutting', from: readClock() })
  }

  const cutAnother = () => {
    setPhase({ kind: 'watching' })
    if (!reducedMotion) play()
    requestAnimationFrame(() => recordRef.current?.focus({ preventScroll: true }))
  }

  const cutting = phase.kind === 'cutting'
  const cutSeconds = cutting ? Math.max(0, clock - phase.from) : 0

  return (
    <section className="lz-hero" data-phase={phase.kind}>
      <div className="lz-hero__bg" aria-hidden>
        <Image src={POSTER} alt="" fill preload sizes="(width < 900px) 385vw, 100vw" />
        <video
          ref={videoRef}
          src={VIDEO}
          data-on={visible ? '' : undefined}
          muted
          loop
          playsInline
          preload="none"
          tabIndex={-1}
          onPlaying={() => {
            setVisible(true)
            setPlaying(true)
          }}
          onPause={() => setPlaying(false)}
          onTimeUpdate={onTimeUpdate}
          onError={() => {
            setBroken(true)
            setVisible(false)
            setPhase({ kind: 'watching' })
          }}
        />
      </div>

      {children}

      {/* Con la jugada lista la barra se esconde pero deja su lugar: la portada no salta. */}
      <div
        className="lz-dock glass"
        role="group"
        aria-label="Probá cortar una jugada"
        inert={ready}
        hidden={broken}
      >
        <p className="lz-hint" aria-hidden>
          {cutting ? (
            <>
              <b>{formatClock(cutSeconds)}</b> Tocá de nuevo para terminar
            </>
          ) : (
            'Tocá el botón y cortá una jugada'
          )}
        </p>
        <button
          type="button"
          className="lz-ctl"
          onClick={rewind}
          disabled={cutting}
          aria-label="Volver 10 segundos"
        >
          <ClockCounterClockwiseIcon weight="bold" />
        </button>
        <button
          ref={recordRef}
          type="button"
          className="lz-rec"
          data-on={cutting ? '' : undefined}
          onClick={onRecord}
          aria-label={cutting ? 'Terminar la jugada' : 'Cortar una jugada'}
        />
        <button
          type="button"
          className="lz-ctl"
          onClick={playing ? pause : play}
          aria-label={playing ? 'Pausar' : 'Reproducir'}
        >
          {playing ? <PauseIcon weight="fill" /> : <PlayIcon weight="fill" />}
        </button>
        <div className="lz-bar" aria-hidden>
          {formatClock(clock)}
          <span className="lz-track">
            {/* A escala real una jugada serían 3 px: el tramo se agranda para que se vea crecer. */}
            {cutting ? (
              <i style={{ width: `calc(18px + ${(cutSeconds / MAX_CLIP_SECONDS) * 22}%)` }} />
            ) : null}
          </span>
          {formatClock(MATCH_SECONDS)}
        </div>
      </div>

      {phase.kind === 'ready' ? (
        <div className="lz-ready glass">
          <ClipLoop from={phase.from} seconds={phase.seconds} once={reducedMotion} />
          <div>
            <p id={resultId} className="lz-ready__t">
              {readyTitle}
              <span>
                {phase.seconds === 1 ? '1 segundo, lista' : `${phase.seconds} segundos, lista`} para
                el grupo.
              </span>
            </p>
            <button
              ref={againRef}
              type="button"
              aria-describedby={resultId}
              onClick={cutAnother}
              className={cn(buttonVariants({ variant: 'pill-glass', size: 'pill-sm' }))}
            >
              Cortar otra
            </button>
          </div>
        </div>
      ) : null}
    </section>
  )
}

/** El tramo cortado, en vertical y repitiéndose. `once`: con "reducir movimiento" pasa una vez. */
function ClipLoop({ from, seconds, once }: { from: number; seconds: number; once: boolean }) {
  const ref = useRef<HTMLVideoElement>(null)

  useEffect(() => {
    const video = ref.current
    if (!video) return
    video.muted = true
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) video.pause()
      else if (!once && video.readyState > 0) video.play().catch(() => undefined)
    })
    observer.observe(video)
    return () => observer.disconnect()
  }, [once])

  const restart = (video: HTMLVideoElement) => {
    video.currentTime = toVideoTime(from, video.duration)
  }

  return (
    <div className="lz-clip">
      <video
        ref={ref}
        src={VIDEO}
        poster={POSTER}
        muted
        loop
        playsInline
        preload="auto"
        aria-hidden
        tabIndex={-1}
        onLoadedMetadata={(event) => {
          const video = event.currentTarget
          restart(video)
          video.play().catch(() => undefined)
        }}
        onTimeUpdate={(event) => {
          const video = event.currentTarget
          const start = toVideoTime(from, video.duration)
          const elapsed = (video.currentTime - start + video.duration) % video.duration
          // Más largo que el video: que siga dando vueltas, ya pasa todo el tramo. El último medio
          // segundo de la vuelta es el salto al inicio, que puede caer un cuadro antes.
          if (seconds >= video.duration || elapsed < seconds) return
          if (elapsed > video.duration - 0.5) return
          if (once) video.pause()
          else restart(video)
        }}
      />
      <BrandLogo brand="replay" className="lz-mark" />
    </div>
  )
}
