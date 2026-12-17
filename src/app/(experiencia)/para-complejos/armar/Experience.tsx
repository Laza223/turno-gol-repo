'use client'

import Image from 'next/image'
import Link from 'next/link'
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type ReactNode,
} from 'react'
import { track } from '@vercel/analytics'
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  ArrowUpRightIcon,
  CheckCircleIcon,
  ClockIcon,
  CopyIcon,
  LockSimpleIcon,
  PauseIcon,
  PlayIcon,
  SpeakerHighIcon,
  SpeakerSlashIcon,
  UserIcon,
} from '@phosphor-icons/react/ssr'
import { Logo } from '@/components/ui/logo'
import { formatArs } from '@/lib/format'
import { nightPreview } from '@/modules/leads/lead-night'
import { startLabelFromMins } from '@/shared/time/operating-day'
import { WhatsappIcon } from '@/components/icons/WhatsappIcon'
import { COURT_BUCKETS, type LeadDraft, type LeadStep } from '@/modules/leads/lead.schema'
import { firstIncompleteStep, nextStep, prevStep, stepSegment } from '@/modules/leads/lead-machine'
import { buildLeadWhatsappMessage, courtsLabel } from '@/modules/leads/lead-message'
import { wizardScheduleSchema } from '@/modules/onboarding/onboarding.schema'
import { contactWhatsappUrl } from '@/lib/contact'
import { patchSignupDraft } from '@/app/(auth)/register/signup-draft'
import { clearLeadDraft, patchLeadDraft, useLeadDraft } from './lead-draft-store'
import { Mascot, type MascotState } from './Mascot'
import { stopGuide, type GuideLine } from './guide-player'
import { GuideVoiceProvider, useActivateVoice, useGuideLine, useGuideVoice } from './guide-voice'
import './experiencia.css'

const OPEN_HOURS = [8, 9, 10, 12, 14, 15, 16, 17, 18, 19, 20, 21]
const CLOSE_HOURS = [21, 22, 23, 0, 1, 2, 3, 4]
const NAMES = ['Fede', 'La 12', 'Martín', 'Veteranos', 'Nico', 'Taller', 'Juli']

type Night = ReturnType<typeof nightPreview>

function Board({ draft, name }: { draft: LeadDraft; name?: string }) {
  const { hours, courts, turn } = nightPreview(draft)
  return (
    <div className="xp-prop">
      <div className="xp-board">
        <div className="xp-sign">{name || 'Tu complejo'}</div>
        <div className="xp-summary">
          {courtsLabel(draft)} <span>Grilla de ejemplo</span>
        </div>
        <div className="xp-grid" aria-hidden style={{ '--cols': courts } as CSSProperties}>
          <span />
          {Array.from({ length: courts }, (_, c) => (
            <span key={c}>Cancha {c + 1}</span>
          ))}
          {hours.map((h, r) => [
            <span key={h} className="xp-hour">
              {h}
            </span>,
            ...Array.from({ length: courts }, (_, c) => {
              const isMatch = c === 0 && h === turn
              const n = (c * 7 + r * 5 + c * r) % 9
              const name = isMatch ? 'Los Pibes' : n < 5 ? NAMES[(c + r) % NAMES.length] : null
              return (
                <span
                  key={h + '-' + c}
                  className="xp-slot"
                  data-booked={!!name}
                  style={{ '--d': r + c } as CSSProperties}
                >
                  {name}
                  {name && <small>{isMatch ? 'Por cobrar' : n < 3 ? 'Fijo' : 'Pagó'}</small>}
                </span>
              )
            }),
          ])}
        </div>
      </div>
    </div>
  )
}

function Talk({
  state,
  line,
  title,
  children,
}: {
  state: MascotState
  line: GuideLine
  title: string
  children: ReactNode
}) {
  const { on } = useGuideVoice()
  const speaking = useGuideLine(line)
  const shown = on && state === 'habla' && !speaking ? 'reposo' : state
  return (
    <div aria-live="polite">
      <div className="xp-talk">
        <Mascot state={shown} size={72} />
        <p>{children}</p>
      </div>
      <h1 className="xp-title">{title}</h1>
    </div>
  )
}

function Notebook() {
  return (
    <div className="xp-paper" aria-hidden>
      Martes
      <br />
      20 hs <s>Martín</s> Fede <em>(¿fijo?)</em>
      <br />
      21 hs Los Pibes · pagó la mitad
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
      <br />
      <s>23 hs Juli</s> no vino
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

function Voice({ moment, children }: { moment: keyof typeof OWNER_AUDIO; children: ReactNode }) {
  const src = OWNER_AUDIO[moment]
  const audio = useRef<HTMLAudioElement>(null)
  const [playing, setPlaying] = useState(false)
  const [seconds, setSeconds] = useState<number | null>(null)
  const bars = [6, 12, 4, 14, 9, 3, 11, 13, 5, 8, 14, 6, 10, 3, 12, 7, 4, 9, 13, 5, 8, 3]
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
    <figure className="xp-voice" data-playing={playing ? 'true' : undefined}>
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
        {src && (
          <div className="xp-voice__row">
            <div className="xp-voice__wave" aria-hidden>
              {bars.map((h, i) => (
                <i key={i} style={{ '--h': h } as CSSProperties} />
              ))}
            </div>
            {seconds !== null && Number.isFinite(seconds) && (
              <span className="xp-voice__time" aria-hidden>
                {`0:${String(seconds).padStart(2, '0')}`}
              </span>
            )}
          </div>
        )}
        {/* Con audio, el texto queda solo para lectores de pantalla: en pantalla sobra. */}
        <blockquote className={src ? 'sr-only' : undefined}>
          <p>{children}</p>
        </blockquote>
        <cite>Dueño de un complejo con TurnoGol</cite>
      </div>
    </figure>
  )
}

/* ───────── Escenas ───────── */

function VoiceButton() {
  const { on, setOn } = useGuideVoice()
  const activate = useActivateVoice()
  return (
    <button
      type="button"
      className="xp-voicebtn"
      aria-pressed={on}
      onClick={() => (on ? setOn(false) : activate())}
    >
      {on ? <SpeakerHighIcon aria-hidden size={18} /> : <SpeakerSlashIcon aria-hidden size={18} />}
      {on ? 'Voz activada' : 'Activar voz'}
    </button>
  )
}

function Entrada({ onStart }: { onStart: () => void }) {
  return (
    <div className="xp-cover">
      <h1 className="xp-poster">
        <span className="xp-script">Una noche</span>{' '}
        <span className="xp-print">
          en tu
          <svg
            aria-hidden
            className="xp-chalk"
            viewBox="0 0 166 78"
            fill="none"
            stroke="currentColor"
            strokeWidth="3.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M9 58c47-38 74-29 68-9-5 20-36-15 9-30 19-7 37-4 62 8" strokeDasharray="7 9" />
            <path d="m138 8 17 23-28 3" />
          </svg>
          <br />
          complejo
        </span>
        <svg aria-hidden viewBox="0 0 418 26" fill="none">
          <path d="M3 21Q147 0 414 8M21 24Q104 9 376 4" stroke="currentColor" strokeWidth="5" />
          <path d="M1 17Q120 2 293 4L375 2Q125 10 9 25Z" fill="currentColor" />
        </svg>
      </h1>
      <p className="xp-lead">
        Esta noche te toca el mostrador. Armá tu grilla, cobrá un turno y cerrá la caja.
      </p>
      <div className="xp-start">
        <button type="button" className="xp-btn xp-btn--go" onClick={onStart}>
          <PlayIcon aria-hidden weight="fill" size={21} /> Empezar la historia
        </button>
        <p>
          <ClockIcon aria-hidden size={16} /> 1 min · Sin cuenta ni tarjeta
        </p>
      </div>
    </div>
  )
}

const REQUEST = { from: 'Nico', text: '¿Tenés cancha para mañana a la noche?' }
const NOTIFS = [
  REQUEST,
  { from: 'Los Pibes', text: 'Che, ¿a qué hora jugamos el jueves?' },
  { from: 'Tu encargado', text: 'Los Pibes, ¿pagaron los dos equipos?' },
  { from: 'Fede', text: 'Guardame la de las 22, después te transfiero' },
]

function Mensajes({ onAnswer }: { onAnswer: (pain: 'siempre' | 'a-veces') => void }) {
  return (
    <div className="xp-scene">
      <div className="xp-prop">
        <div className="xp-lock">
          <LockSimpleIcon aria-hidden size={18} weight="fill" />
          <div className="xp-lock__time">23:40</div>
          <div>Un martes cualquiera</div>
          <div className="xp-notifs">
            {NOTIFS.map((n, i) => (
              <div key={n.from} className="xp-notif" style={{ '--d': i } as CSSProperties}>
                <b>
                  <WhatsappIcon className="xp-wa-icon" />
                  {n.from} <small>ahora</small>
                </b>
                {n.text}
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="xp-copy">
        <Talk state="cabeza" line="01-mensajes" title="¿Te pasa?">
          Son las 23:40 y el teléfono no para.
        </Talk>
        <div className="xp-answers xp-answers--2">
          <button type="button" className="xp-btn" onClick={() => onAnswer('siempre')}>
            Todas las noches
          </button>
          <button type="button" className="xp-btn" onClick={() => onAnswer('a-veces')}>
            A veces
          </button>
        </div>
      </div>
    </div>
  )
}

function Canchas({
  draft,
  onPick,
}: {
  draft: LeadDraft
  onPick: (c: LeadDraft['courts']) => void
}) {
  return (
    <div className="xp-scene">
      <div className="xp-prop">
        <Notebook />
      </div>
      <div className="xp-copy">
        <Talk state="habla" line="02-canchas" title="¿Cuántas canchas tenés?">
          Vamos a pasar tu cuaderno en limpio.
        </Talk>
        <div className="xp-answers">
          {COURT_BUCKETS.map((n) => (
            <button
              key={n}
              type="button"
              className="xp-btn"
              aria-pressed={draft.courts === n}
              onClick={() => onPick(n)}
            >
              {n}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

function Horario({
  draft,
  open,
  onOpen,
  onDone,
}: {
  draft: LeadDraft
  open: number | null
  onOpen: (hour: number) => void
  onDone: (s: NonNullable<LeadDraft['schedule']>) => void
}) {
  const hours = open === null ? OPEN_HOURS : CLOSE_HOURS.filter((h) => h !== open)
  const pick = (hour: number) => {
    if (open === null) return onOpen(hour)
    const parsed = wizardScheduleSchema.safeParse({ openHour: open, closeHour: hour })
    if (parsed.success) onDone(parsed.data)
  }
  return (
    <div className="xp-scene">
      <Board
        draft={open === null ? draft : { ...draft, schedule: { openHour: open, closeHour: 0 } }}
      />
      <div className="xp-copy">
        <Talk
          state="habla"
          line={open === null ? '03-abre' : '04-cierra'}
          title={open === null ? '¿A qué hora abrís?' : '¿Y hasta qué hora tenés turnos?'}
        >
          {open === null
            ? 'Ahí están tus canchas.'
            : 'Abrís a las ' + startLabelFromMins(open * 60) + '.'}
        </Talk>
        <div className="xp-answers">
          {hours.map((h) => (
            <button
              key={h}
              type="button"
              className="xp-btn"
              aria-pressed={
                h === (open === null ? draft.schedule?.openHour : draft.schedule?.closeHour)
              }
              aria-label={
                open === null
                  ? 'Abro a las ' + h
                  : h === 0
                    ? 'Hasta las 00, medianoche'
                    : 'Hasta las ' + h
              }
              onClick={() => pick(h)}
            >
              {startLabelFromMins(h * 60)}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

function Nombre({
  draft,
  onDone,
  onSkip,
}: {
  draft: LeadDraft
  onDone: (name: string) => void
  onSkip: () => void
}) {
  const [value, setValue] = useState(draft.name ?? '')
  const form = useRef<HTMLFormElement>(null)
  // En iOS el teclado achica el viewport visual pero no la altura en CSS.
  useEffect(() => {
    const viewport = window.visualViewport
    if (!viewport) return
    const resize = () => {
      if (viewport.scale !== 1 || !form.current) return
      form.current.style.setProperty('--visible-height', viewport.height + 'px')
      form.current.dataset.compact = String(viewport.height < 560)
    }
    resize()
    viewport.addEventListener('resize', resize)
    return () => viewport.removeEventListener('resize', resize)
  }, [])
  const clean = value.trim()
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (clean.length >= 2) onDone(clean)
  }
  return (
    <form ref={form} className="xp-scene" onSubmit={submit}>
      <Board draft={draft} name={clean} />
      <div className="xp-copy">
        <Talk state="habla" line="05-nombre" title="¿Cómo se llama tu complejo?">
          Ya es tu grilla. Solo le falta el cartel.
        </Talk>
        <div className="xp-field">
          <input
            className="xp-input"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="Nombre del complejo"
            aria-label="Nombre del complejo"
            maxLength={100}
            autoComplete="organization"
            enterKeyHint="done"
          />
          <button type="submit" className="xp-btn xp-btn--go" disabled={clean.length < 2}>
            Listo
          </button>
        </div>
        <button type="button" className="xp-link" onClick={onSkip}>
          Ahora no
        </button>
      </div>
    </form>
  )
}

// Un único turno ficticio y su consumo, en centavos. No son tarifas del complejo.
const TEAM_SHARE = 2_500_000
const CANTEEN = 1_200_000

function Receipt({ night, index, charged }: { night: Night; index: number; charged: boolean }) {
  if (index === 1)
    return (
      <>
        <div className="xp-request">
          <b>{REQUEST.from} · 23:40</b>
          {REQUEST.text}
        </div>
        <div className="xp-confirmed">
          <CheckCircleIcon weight="fill" size={26} aria-hidden />
          Reservó desde tu link
        </div>
        <div className="xp-row">
          Mañana <b>{night.turn}</b>
        </div>
        <div className="xp-row">
          Cancha <b>{night.bookingCourt}</b>
        </div>
      </>
    )
  if (index === 2)
    return (
      <>
        <h2>Caja de la noche</h2>
        <p>Un turno y su consumo</p>
        <div className="xp-row">
          Turnos <b>{formatArs(TEAM_SHARE * 2)}</b>
        </div>
        <div className="xp-row">
          Cantina <b>{formatArs(CANTEEN)}</b>
        </div>
        <div className="xp-row xp-total">
          Total <b>{formatArs(TEAM_SHARE * 2 + CANTEEN)}</b>
        </div>
      </>
    )
  return (
    <>
      <h2>Los Pibes</h2>
      <p>Cancha 1 · {night.turn}</p>
      <div className="xp-row">
        <div>
          Equipo de Fede<small>Pagó en efectivo</small>
        </div>
        <b>{formatArs(TEAM_SHARE)}</b>
      </div>
      <div className="xp-row">
        <div>
          Equipo de Nico
          <small data-pending={!charged}>
            {charged ? 'Pagó por transferencia' : 'Falta cobrar'}
          </small>
        </div>
        <b>{formatArs(TEAM_SHARE)}</b>
      </div>
      <div className="xp-row xp-total">
        Cobrado <b>{formatArs(charged ? TEAM_SHARE * 2 : TEAM_SHARE)}</b>
      </div>
      {charged && <strong className="xp-stamp">Pagado</strong>}
    </>
  )
}

function NightVoice({ step }: { step: number }) {
  if (step === 1)
    return (
      <Voice moment="reserva">
        Yo pensaba que mis clientes no iban a reservar por una página ni locos. Son medio duros con
        la tecnología. Y nada que ver, aprietan tres botones y listo.
      </Voice>
    )
  if (step === 2)
    return (
      <Voice moment="caja">
        Yo no tenía idea de cuánta plata hacía el complejo. Cuando lo vi todo junto no lo podía
        creer. Y la cantina, que antes no anotaba ni en el cuaderno, a veces me deja más que las
        canchas.
      </Voice>
    )
  return null
}

function Noche({
  draft,
  moment,
  onNext,
}: {
  draft: LeadDraft
  moment: number
  onNext: () => void
}) {
  const charged = moment > 0
  const night = nightPreview(draft)
  const index = Math.max(0, moment - 1)
  return (
    <div className="xp-scene">
      <div className="xp-prop">
        <div className="xp-receipt" aria-live="polite">
          <div className="xp-receipt__head">
            {draft.name || 'Tu complejo'} <span>Ejemplo</span>
          </div>
          <Receipt night={night} index={index} charged={charged} />
        </div>
        <NightVoice step={index} />
      </div>
      <div className="xp-copy">
        {index === 0 &&
          (charged ? (
            <Talk state="festeja" line="07-cobrado" title="Turno cobrado.">
              Cobrado. Así de fácil lo hace tu encargado desde el celular.
            </Talk>
          ) : (
            <Talk state="habla" line="06-cobrar" title="Falta el equipo de Nico.">
              Este turno lo pagan entre diez. Un equipo ya pagó y el otro no. Cobrale vos.
            </Talk>
          ))}
        {index === 1 && (
          <Talk state="festeja" line="08-reserva" title="Nico ya tiene cancha.">
            ¿Te acordás del mensaje de las 23:40? Ahora reservan solos desde tu link, sin bajar
            ninguna app.
          </Talk>
        )}
        {index === 2 && (
          <Talk state="habla" line="09-caja" title="Así cerró tu caja.">
            Cerró la noche. Desde tu casa ves cuánto entró por turnos y cuánto por la cantina.
          </Talk>
        )}
        <button type="button" className="xp-btn xp-btn--go" onClick={onNext}>
          {!charged
            ? 'Cobrar ' + formatArs(TEAM_SHARE)
            : ['Ver la reserva de Nico', 'Ver la caja', 'Ver cómo empezar'][index]}
          <ArrowRightIcon aria-hidden size={20} />
        </button>
      </div>
    </div>
  )
}

const FAQ = [
  {
    q: 'Mis clientes me escriben por WhatsApp',
    a: 'Podés seguir hablando por WhatsApp. Al que te pregunta por horarios le pasás tu link y reserva solo.',
  },
  {
    q: 'No quiero cobrar con Mercado Pago',
    a: 'La seña online es opcional y viene apagada. Podés seguir cobrando en efectivo o por transferencia en el mostrador.',
  },
  {
    q: 'No quiero que el encargado vea mis números',
    a: 'El encargado tiene su propio usuario. Cobra, vende y carga turnos. No cambia tus tarifas ni ve los números del mes.',
  },
]

function Cierre({ draft, onRestart }: { draft: LeadDraft; onRestart: () => void }) {
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'manual'>('idle')
  const message = buildLeadWhatsappMessage(draft)
  const { open, close } = nightPreview(draft)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message)
      setCopyState('copied')
    } catch {
      setCopyState('manual')
    }
  }
  return (
    <div className="xp-scene xp-close">
      <div className="xp-copy">
        <h1 className="xp-title">Probalo 30 días gratis, sin tarjeta.</h1>
        <p className="xp-lead">
          Mandanos una foto de tu cuaderno y te lo dejamos cargado. Si no te sirve, lo dejás cuando
          quieras.
        </p>
        <div className="xp-msg">
          <small>Así queda tu mensaje</small>
          <p>{message}</p>
          <button type="button" className="xp-link" onClick={copy}>
            <CopyIcon aria-hidden size={16} />
            {copyState === 'copied'
              ? 'Mensaje copiado'
              : copyState === 'manual'
                ? 'Seleccioná el texto y copialo'
                : 'Copiar el mensaje'}
          </button>
        </div>
      </div>
      <div className="xp-faq">
        <h2>{draft.name || 'Tu complejo'}</h2>
        <p>
          {courtsLabel(draft)} · {open} a {close}
        </p>
        <button type="button" className="xp-link" onClick={onRestart}>
          Empezar de nuevo
        </button>
        {FAQ.map((f) => (
          <details key={f.q}>
            <summary>{f.q}</summary>
            <p>{f.a}</p>
          </details>
        ))}
        <details>
          <summary>¿Cuánto sale después de los 30 días?</summary>
          <p>
            Depende de cuántas canchas tengas. <Link href="/precios">Ver precios</Link>
          </p>
        </details>
      </div>
      <div className="xp-actions">
        <a
          className="xp-btn xp-btn--go"
          href={contactWhatsappUrl(message)}
          onClick={() => track('experiencia_whatsapp')}
        >
          <WhatsappIcon className="xp-wa-icon" /> Abrir WhatsApp
        </a>
        <Link
          href="/register"
          className="xp-link"
          onClick={() => draft.schedule && patchSignupDraft({ schedule: draft.schedule })}
        >
          Prefiero crear mi cuenta solo
        </Link>
      </div>
    </div>
  )
}

function Backdrop({ step }: { step: LeadStep }) {
  const inside = step === 'canchas' || step === 'horario' || step === 'nombre' || step === 'noche'
  return (
    <div className="xp-backdrop" aria-hidden>
      <div className="xp-art">
        <picture>
          <source
            media="(max-width: 900px) and (max-aspect-ratio: 3/4)"
            srcSet="/story-art/barrio-vertical.webp"
          />
          <Image
            src="/story-art/barrio.webp"
            alt=""
            fill
            unoptimized
            loading="eager"
            fetchPriority="high"
          />
        </picture>
        {inside && (
          <Image
            className="xp-interior"
            src="/story-art/cantina.webp"
            alt=""
            fill
            unoptimized
            loading="eager"
          />
        )}
        {!inside && (
          <>
            <i className="xp-lamp" />
            <i className="xp-star" />
          </>
        )}
      </div>
    </div>
  )
}

export function Experience() {
  const { ready, draft } = useLeadDraft()
  const [picked, setPicked] = useState<LeadStep | null>(null)
  const step: LeadStep = picked ?? (ready ? firstIncompleteStep(draft) : 'entrada')
  const [open, setOpen] = useState<number | null>(null)
  const [moment, setMoment] = useState(0)
  const go = (to: LeadStep) => {
    setOpen(null)
    setMoment(0)
    setPicked(to)
  }
  const back = () => {
    if (step === 'horario' && open !== null) return setOpen(null)
    if (step === 'noche' && moment > 0) return setMoment(moment - 1)
    go(prevStep(step))
    if (step === 'cierre') setMoment(3)
    if (step === 'nombre') setOpen(draft.schedule?.openHour ?? null)
  }
  const restart = () => {
    clearLeadDraft()
    go('entrada')
  }
  // Un evento por pantalla vista: muestra en qué paso se va la gente. Nunca manda el nombre.
  useEffect(() => {
    if (ready && (picked !== null || step === 'entrada')) track('experiencia_paso', { paso: step })
  }, [ready, step, picked])
  const save = (patch: LeadDraft) => {
    patchLeadDraft(patch)
    go(nextStep(step))
  }

  const nextMoment = () => {
    if (moment === 3) return save({ nightSeen: true })
    if (moment > 0) track('experiencia_paso', { paso: 'noche-' + (moment + 1) })
    setMoment(moment + 1)
  }
  const cover = step === 'entrada'
  // El cobro se sella sobre el mismo comprobante, sin desmontar la escena.
  const scene = step + '-' + Math.max(1, moment) + '-' + open
  const view = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (picked !== null) {
      view.current?.focus({ preventScroll: true })
      window.scrollTo({ top: 0, behavior: 'instant' })
    }
  }, [scene, picked])
  useEffect(() => () => stopGuide(), [])

  return (
    <GuideVoiceProvider>
      <div className="xp" data-step={step}>
        <Backdrop step={step} />
        <div className="xp-wrap">
          <header className="xp-top">
            {cover ? (
              <Logo textClassName="text-white" accentClassName="xp-accent" />
            ) : (
              <button type="button" className="xp-back" aria-label="Volver" onClick={back}>
                <ArrowLeftIcon aria-hidden size={22} />
              </button>
            )}
            {cover ? (
              <Link href="/register" className="xp-register">
                Crear cuenta <ArrowUpRightIcon aria-hidden size={16} />
              </Link>
            ) : (
              <div
                className="xp-progress"
                role="progressbar"
                aria-label="Historia"
                aria-valuemin={1}
                aria-valuemax={5}
                aria-valuenow={stepSegment(step) + 1}
              >
                {[0, 1, 2, 3, 4].map((n) => (
                  <i key={n} data-on={n <= stepSegment(step)} />
                ))}
              </div>
            )}
            <VoiceButton />
          </header>
          <div key={scene} ref={view} className="xp-view" tabIndex={-1}>
            {cover && <Entrada onStart={() => go('mensajes')} />}
            {step === 'mensajes' && <Mensajes onAnswer={(pain) => save({ pain })} />}
            {step === 'canchas' && <Canchas draft={draft} onPick={(courts) => save({ courts })} />}
            {step === 'horario' && (
              <Horario
                draft={draft}
                open={open}
                onOpen={setOpen}
                onDone={(schedule) => save({ schedule })}
              />
            )}
            {step === 'nombre' && (
              <Nombre
                draft={draft}
                onDone={(name) => save({ name, nameSkipped: false })}
                onSkip={() => save({ name: undefined, nameSkipped: true })}
              />
            )}
            {step === 'noche' && <Noche draft={draft} moment={moment} onNext={nextMoment} />}
            {step === 'cierre' && <Cierre draft={draft} onRestart={restart} />}
          </div>
        </div>
      </div>
    </GuideVoiceProvider>
  )
}
