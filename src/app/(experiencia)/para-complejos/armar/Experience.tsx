'use client'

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
  PauseIcon,
  PlayIcon,
  SpeakerHighIcon,
  SpeakerSlashIcon,
  UserIcon,
} from '@phosphor-icons/react/ssr'
import { WhatsappIcon } from '@/components/icons/WhatsappIcon'
import { COURT_BUCKETS, type LeadDraft, type LeadStep } from '@/modules/leads/lead.schema'
import { firstIncompleteStep, nextStep, prevStep, stepSegment } from '@/modules/leads/lead-machine'
import {
  buildLeadWhatsappMessage,
  courtsLabel,
  priceLabel,
  scheduleLabel,
} from '@/modules/leads/lead-message'
import { wizardScheduleSchema } from '@/modules/onboarding/onboarding.schema'
import { referralCodeSchema } from '@/modules/referrals/referral.schema'
import { contactWhatsappUrl } from '@/lib/contact'
import { readStoredReferralCode } from '@/lib/referral-storage'
import { patchSignupDraft } from '@/app/(auth)/register/signup-draft'
import { clearLeadDraft, patchLeadDraft, useLeadDraft } from './lead-draft-store'
import { Mascot, type MascotState } from './Mascot'
import { stopGuide, type GuideLine } from './guide-player'
import { GuideVoiceProvider, useActivateVoice, useGuideLine, useGuideVoice } from './guide-voice'
import './experiencia.css'

const OPEN_HOURS = [8, 9, 10, 12, 14, 15, 16, 17, 18, 19, 20, 21]
const CLOSE_HOURS = [21, 22, 23, 0, 1, 2, 3, 4]
const NAMES = ['Los Pibes', 'Fede', 'La 12', 'Martín', 'Veteranos', 'Nico', 'Taller', 'Juli']

const pad = (h: number) => `${String(h % 24).padStart(2, '0')}:00`

type SlotKind = 'libre' | 'fijo' | 'turno' | 'debe'

function slotFor(col: number, row: number): { kind: SlotKind; name?: string } {
  const n = (col * 7 + row * 5 + col * row) % 9
  if (n < 3) return { kind: 'fijo', name: NAMES[(col + row) % NAMES.length] }
  if (n < 5) return { kind: 'turno', name: NAMES[(col * 3 + row) % NAMES.length] }
  return { kind: 'libre' }
}

const KIND_LABEL: Record<SlotKind, string> = {
  libre: '',
  fijo: 'Fijo',
  turno: 'Pagó',
  debe: 'Falta cobrar',
}

/** Últimas horas de la noche del complejo (hasta 6 filas), en el orden en que pasan. */
function gridHours(draft: LeadDraft): number[] {
  const open = draft.schedule?.openHour ?? 18
  const rawClose = draft.schedule?.closeHour ?? 0
  const close = rawClose <= 4 ? rawClose + 24 : rawClose
  const all: number[] = []
  for (let h = open; h < close; h++) all.push(h)
  return all.slice(-6)
}

function courtColumns(draft: LeadDraft): number {
  if (!draft.courts) return 3
  return Math.min(draft.courts === '8+' ? 8 : Number(draft.courts), 4)
}

function Grid({ draft, focus }: { draft: LeadDraft; focus?: GridFocus }) {
  const cols = courtColumns(draft)
  const hours = gridHours(draft)
  // El momento se ancla a su hora real; si el complejo no abre a esa hora, a la última fila.
  const hourRow = focus ? hours.findIndex((h) => h % 24 === focus.hour) : -1
  const focusRow = hourRow >= 0 ? hourRow : hours.length - 1
  const focusCol = focus ? Math.min(focus.col, cols - 1) : -1
  return (
    // Decorativa: los turnos son de ejemplo y lo que importa lo dice el globo del personaje.
    <div className="xp-grid" aria-hidden style={{ '--cols': cols } as CSSProperties}>
      <span />
      {Array.from({ length: cols }, (_, c) => (
        <span key={c} className="xp-grid__head">
          Cancha {c + 1}
        </span>
      ))}
      {hours.map((h, r) => [
        <span key={`h${h}`} className="xp-grid__hour">
          {pad(h)}
        </span>,
        ...Array.from({ length: cols }, (_, c) => {
          const isFocus = focus !== undefined && c === focusCol && r === focusRow
          const s = isFocus ? { kind: focus.kind, name: focus.name } : slotFor(c, r)
          return (
            <span
              key={`${h}-${c}`}
              className="xp-slot"
              data-kind={s.kind}
              data-focus={isFocus ? 'true' : undefined}
              style={{ '--d': r + c * 2 } as CSSProperties}
            >
              {s.name}
              {s.kind !== 'libre' && <small>{KIND_LABEL[s.kind]}</small>}
            </span>
          )
        }),
      ])}
    </div>
  )
}

type GridFocus = { hour: number; col: number; kind: SlotKind; name: string }

function Talk({
  state,
  line,
  children,
}: {
  state: MascotState
  line?: GuideLine
  children: ReactNode
}) {
  const { on } = useGuideVoice()
  const speaking = useGuideLine(line)
  // Con la voz prendida, la boca se mueve solo mientras suena la frase.
  const shown: MascotState = on && state === 'habla' && !speaking ? 'reposo' : state
  return (
    <div className="xp-talk">
      <Mascot state={speaking && state === 'reposo' ? 'habla' : shown} size={96} />
      <p className="xp-bubble" aria-live="polite">
        {children}
      </p>
    </div>
  )
}

function Sign({ name }: { name?: string }) {
  return (
    <div className="xp-sign" data-empty={name ? undefined : 'true'}>
      {name ?? 'Tu complejo'}
    </div>
  )
}

function Notebook() {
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
    <div className="xp-scene">
      <div className="xp-stage">
        <span className="xp-eyebrow">Solo para complejos de fútbol</span>
        <h1 className="xp-h1">
          Armá tu complejo y mirá cómo sería <em>esta noche</em>.
        </h1>
        <p className="xp-lead">Te lleva un minuto y es todo tocando. Sin cuenta y sin tarjeta.</p>
        <div className="xp-hero-masc">
          <Mascot state="festeja" size={150} />
        </div>
        <VoiceButton />
      </div>
      <button type="button" className="xp-btn xp-btn--go" onClick={onStart}>
        Empezar
        <ArrowRightIcon aria-hidden size={20} />
      </button>
      <Link href="/register" className="xp-link">
        Prefiero crear mi cuenta solo
      </Link>
    </div>
  )
}

const NOTIFS = [
  { from: 'Nico', text: '¿Tenés cancha mañana a las 9?' },
  { from: 'Los Pibes', text: 'Che, ¿a qué hora jugamos el jueves?' },
  { from: 'Tu encargado', text: 'El de las 21, ¿pagó o no pagó?' },
  { from: 'Fede', text: 'Guardame la de las 22, después te transfiero' },
]

function Mensajes({ onAnswer }: { onAnswer: (pain: 'siempre' | 'a-veces') => void }) {
  return (
    <div className="xp-scene">
      <div className="xp-stage">
        <div className="xp-lock">
          <div className="xp-lock__time">23:40</div>
          <div className="xp-lock__date">Un martes cualquiera</div>
          <div className="xp-notifs">
            {NOTIFS.map((n, i) => (
              <div key={n.from} className="xp-notif" style={{ '--d': i } as CSSProperties}>
                <b>
                  {n.from} <span>ahora</span>
                </b>
                {n.text}
              </div>
            ))}
          </div>
        </div>
      </div>
      <Talk state="cabeza" line="01-mensajes">
        Son las 23:40 y el teléfono no para. ¿Te pasa?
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
      <Sign />
      <div className="xp-board" data-built="false">
        <Notebook />
      </div>
      <Talk state="habla" line="02-canchas">
        Vamos a pasar tu cuaderno en limpio. ¿Cuántas canchas tenés?
      </Talk>
      <div className="xp-answers xp-answers--4">
        {COURT_BUCKETS.map((n) => (
          <button
            key={n}
            type="button"
            className="xp-btn xp-btn--num"
            aria-pressed={draft.courts === n}
            onClick={() => onPick(n)}
          >
            {n}
          </button>
        ))}
      </div>
    </div>
  )
}

function Horario({
  draft,
  onDone,
}: {
  draft: LeadDraft
  onDone: (s: NonNullable<LeadDraft['schedule']>) => void
}) {
  const [open, setOpen] = useState<number | null>(null)
  const pickClose = (closeHour: number) => {
    if (open === null) return
    const parsed = wizardScheduleSchema.safeParse({ openHour: open, closeHour })
    if (parsed.success) onDone(parsed.data)
  }
  return (
    <div className="xp-scene">
      <Sign />
      <div className="xp-board" data-built="true">
        <Grid
          draft={open === null ? draft : { ...draft, schedule: { openHour: open, closeHour: 0 } }}
        />
      </div>
      <Talk state="habla" line={open === null ? '03-abre' : '04-cierra'}>
        {open === null
          ? 'Ahí están tus canchas. ¿A qué hora abrís?'
          : '¿Y hasta qué hora tenés turnos?'}
      </Talk>
      <div className="xp-answers xp-answers--4">
        {open === null
          ? OPEN_HOURS.map((h) => (
              <button
                key={h}
                type="button"
                className="xp-btn xp-btn--num"
                aria-label={`Abro a las ${h}`}
                onClick={() => setOpen(h)}
              >
                {h}
              </button>
            ))
          : CLOSE_HOURS.filter((h) => h !== open).map((h) => (
              <button
                key={h}
                type="button"
                className="xp-btn xp-btn--num"
                aria-label={h === 0 ? 'Hasta las 00, medianoche' : `Hasta las ${h}`}
                onClick={() => pickClose(h)}
              >
                {String(h).padStart(2, '0')}
              </button>
            ))}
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
  const clean = value.trim()
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (clean.length >= 2) onDone(clean)
  }
  return (
    <form className="xp-scene" onSubmit={submit}>
      <Sign name={clean || undefined} />
      <div className="xp-board" data-built="true">
        <Grid draft={draft} />
      </div>
      <Talk state="habla" line="05-nombre">
        Ya es tu grilla. Solo le falta el cartel. ¿Cómo se llama tu complejo?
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
    </form>
  )
}

type Beat = {
  time: string
  say: string
  line: GuideLine
  focus?: GridFocus
  mascot: MascotState
  /** Momento que espera un toque del dueño: qué dice después de hacerlo. */
  done?: { say: string; line: GuideLine }
}

const BEATS: Beat[] = [
  {
    time: '21:00',
    say: 'Este turno lo pagan entre diez. Un equipo ya pagó y el otro no. Cobrale vos.',
    line: '06-cobrar',
    focus: { hour: 21, col: 0, kind: 'debe', name: 'Los Pibes' },
    mascot: 'habla',
    done: {
      say: 'Cobrado. Así de fácil lo hace tu encargado desde el celular.',
      line: '07-cobrado',
    },
  },
  {
    time: '23:40',
    say: '¿Te acordás del mensaje de las 23:40? Ahora reservan solos desde tu link, sin bajar ninguna app.',
    line: '08-reserva',
    mascot: 'festeja',
  },
  {
    time: '01:00',
    say: 'Cerró la noche. Desde tu casa ves cuánto entró por turnos y cuánto por la cantina.',
    line: '09-caja',
    mascot: 'habla',
  },
]

function ChargeCard({ charged, onCharge }: { charged: boolean; onCharge: () => void }) {
  return (
    <div className="xp-card">
      <div className="xp-card__sub">Cancha 1 · 21:00</div>
      <div className="xp-card__title">Turno de Los Pibes</div>
      <div className="xp-row">
        Equipo de Fede <span className="xp-tag xp-tag--ok">Pagó en efectivo</span>
      </div>
      <div className="xp-row">
        Equipo de Nico
        {charged ? (
          <span className="xp-tag xp-tag--ok">Pagó por transferencia</span>
        ) : (
          <button type="button" className="xp-mini" onClick={onCharge}>
            Cobrar
          </button>
        )}
      </div>
    </div>
  )
}

function BookingCard() {
  return (
    <div className="xp-card">
      <div className="xp-card__sub">Turno nuevo · reservó desde tu link</div>
      <div className="xp-card__title">Nico · mañana 9:00 · Cancha 2</div>
    </div>
  )
}

function CashCard() {
  return (
    <div className="xp-card">
      <div className="xp-card__sub">Ejemplo</div>
      <div className="xp-card__title">Caja de la noche</div>
      <div className="xp-bars">
        <div className="xp-bar">
          Turnos <i style={{ '--w': '78%' } as CSSProperties} />
        </div>
        <div className="xp-bar">
          Cantina <i data-tone="b" style={{ '--w': '58%' } as CSSProperties} />
        </div>
      </div>
    </div>
  )
}

/** Lo que agrega cada momento arriba de la grilla y, en dos de ellos, el audio del dueño. */
function NightExtras({
  step,
  charged,
  onCharge,
}: {
  step: number
  charged: boolean
  onCharge: () => void
}) {
  if (step === 0) return <ChargeCard charged={charged} onCharge={onCharge} />
  if (step === 1) return <BookingCard />
  return <CashCard />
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

function Noche({ draft, onDone }: { draft: LeadDraft; onDone: () => void }) {
  const [i, setI] = useState(0)
  const [charged, setCharged] = useState(false)
  const beat = BEATS[i] ?? BEATS[0]!
  const last = i === BEATS.length - 1
  const done = charged ? beat.done : undefined
  // El turno del primer momento pasa de "Falta cobrar" a "Pagó" cuando el dueño lo cobra.
  const focus: GridFocus | undefined =
    done && beat.focus ? { ...beat.focus, kind: 'turno' } : beat.focus
  const advance = () => {
    if (last) return onDone()
    track('experiencia_paso', { paso: `noche-${i + 2}` })
    setI(i + 1)
  }
  return (
    <div className="xp-scene">
      <div className="xp-stories" aria-hidden>
        {BEATS.map((b, n) => (
          <i key={b.time} data-on={n <= i} />
        ))}
      </div>
      <div className="xp-signrow">
        <Sign name={draft.name} />
        <span className="xp-clock" key={beat.time}>
          {beat.time}
        </span>
      </div>
      <div className="xp-board" data-built="true" key={i}>
        <Grid draft={draft} focus={focus} />
        <NightExtras step={i} charged={charged} onCharge={() => setCharged(true)} />
      </div>
      <NightVoice step={i} />
      <Talk state={done ? 'festeja' : beat.mascot} line={done?.line ?? beat.line}>
        {done?.say ?? beat.say}
      </Talk>
      <button
        type="button"
        className="xp-btn xp-btn--go"
        disabled={Boolean(beat.done) && !charged}
        onClick={advance}
      >
        {last ? 'Ver cómo empezar' : 'Seguir'}
        <ArrowRightIcon aria-hidden size={20} />
      </button>
    </div>
  )
}

const FAQ = [
  {
    q: 'Mis clientes me escriben por WhatsApp',
    a: 'No te sacamos WhatsApp. Al que pregunta horarios le pasás tu link y reserva solo. Y si querés, sumás el asistente que responde y reserva por WhatsApp, que se paga aparte.',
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

function Cierre({
  draft,
  prices,
  onRestart,
}: {
  draft: LeadDraft
  prices: readonly number[]
  onRestart: () => void
}) {
  const [copied, setCopied] = useState(false)
  // El storage es input no confiable: solo entra al mensaje un código con formato válido.
  const [referral] = useState(() => referralCodeSchema.safeParse(readStoredReferralCode()).data)
  const message = buildLeadWhatsappMessage(draft, referral)
  const details = [
    draft.name,
    courtsLabel(draft),
    scheduleLabel(draft) && `abre ${scheduleLabel(draft)}`,
  ]
    .filter(Boolean)
    .join(' · ')
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }
  return (
    <div className="xp-scene">
      <div className="xp-close">
        <div className="xp-summary">
          <h2>Tu complejo ya está armado.</h2>
          {details && <p>{details}</p>}
          <button type="button" className="xp-link xp-link--restart" onClick={onRestart}>
            Empezar de nuevo
          </button>
        </div>
        <p className="xp-offer">
          <b>Probalo 30 días gratis, sin tarjeta.</b> Mandanos una foto de tu cuaderno y te lo
          dejamos cargado. Si no te sirve, lo dejás cuando quieras.
        </p>
        <p className="xp-price">
          {priceLabel(draft, prices)} <Link href="/precios">Ver precios</Link>
        </p>
        <div className="xp-faq">
          {FAQ.map((f) => (
            <details key={f.q}>
              <summary>{f.q}</summary>
              <p>{f.a}</p>
            </details>
          ))}
        </div>
        <div className="xp-msg">
          <small>Tu mensaje, ya escrito</small>
          {message}
        </div>
      </div>
      <div className="xp-send">
        <a
          className="xp-btn xp-btn--wa"
          href={contactWhatsappUrl(message)}
          onClick={() => track('experiencia_whatsapp')}
        >
          <WhatsappIcon className="xp-wa-icon" />
          Enviar por WhatsApp
        </a>
        <button type="button" className="xp-link" onClick={copy}>
          {copied ? 'Mensaje copiado' : 'Copiar el mensaje'}
        </button>
        <Link
          href="/register"
          className="xp-link"
          style={{ paddingTop: 0 }}
          onClick={() => draft.schedule && patchSignupDraft({ schedule: draft.schedule })}
        >
          Prefiero crear mi cuenta solo
        </Link>
      </div>
    </div>
  )
}

/* ───────── Contenedor ───────── */

function VoiceToggle() {
  const { on, setOn } = useGuideVoice()
  const activate = useActivateVoice()
  return (
    <button
      type="button"
      className="xp-back xp-voicetoggle"
      aria-label={on ? 'Apagar la voz' : 'Activar la voz'}
      aria-pressed={on}
      onClick={() => (on ? setOn(false) : activate())}
    >
      {on ? <SpeakerHighIcon aria-hidden size={20} /> : <SpeakerSlashIcon aria-hidden size={20} />}
    </button>
  )
}

/** `prices`: lista del plan por cantidad de canchas, en centavos. La pasa la página. */
export function Experience({ prices }: { prices: readonly number[] }) {
  const { ready, draft } = useLeadDraft()
  const [picked, setPicked] = useState<LeadStep | null>(null)
  const step: LeadStep = picked ?? (ready ? firstIncompleteStep(draft) : 'entrada')
  const go = (to: LeadStep) => setPicked(to)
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

  return (
    <GuideVoiceProvider>
      <div className="xp">
        <div className="xp__col">
          <div className="xp-top">
            <button
              type="button"
              className="xp-back"
              hidden={step === 'entrada'}
              aria-label="Volver"
              onClick={() => go(prevStep(step))}
            >
              <ArrowLeftIcon aria-hidden size={22} />
            </button>
            <div className="xp-progress" aria-hidden>
              {[0, 1, 2, 3, 4].map((n) => (
                <i key={n} data-on={n <= stepSegment(step)} />
              ))}
            </div>
            <VoiceToggle />
            <span className="xp-brand">
              Turno<b>Gol</b>
            </span>
          </div>

          {/* Al cambiar de escena el foco va al contenedor nuevo: sin esto cae al body. */}
          <div
            key={step}
            className="xp-view"
            tabIndex={-1}
            ref={(el) => {
              if (picked !== null) el?.focus({ preventScroll: true })
            }}
          >
            {step === 'entrada' && <Entrada onStart={() => go('mensajes')} />}
            {step === 'mensajes' && <Mensajes onAnswer={(pain) => save({ pain })} />}
            {step === 'canchas' && <Canchas draft={draft} onPick={(courts) => save({ courts })} />}
            {step === 'horario' && (
              <Horario draft={draft} onDone={(schedule) => save({ schedule })} />
            )}
            {step === 'nombre' && (
              <Nombre
                draft={draft}
                onDone={(name) => save({ name })}
                onSkip={() => save({ name: undefined, nameSkipped: true })}
              />
            )}
            {step === 'noche' && <Noche draft={draft} onDone={() => save({ nightSeen: true })} />}
            {step === 'cierre' && <Cierre draft={draft} prices={prices} onRestart={restart} />}
          </div>
        </div>
      </div>
    </GuideVoiceProvider>
  )
}
