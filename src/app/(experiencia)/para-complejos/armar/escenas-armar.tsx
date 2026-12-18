'use client'

import Link from 'next/link'
import { useEffect, useState, type CSSProperties } from 'react'
import { SpeakerHighIcon, SpeakerSlashIcon } from '@phosphor-icons/react/ssr'
import { WhatsappIcon } from '@/components/icons/WhatsappIcon'
import type { LeadDraft, LeadFixed } from '@/modules/leads/lead.schema'
import { wizardScheduleSchema } from '@/modules/onboarding/onboarding.schema'
import { dayName, openHours } from '@/modules/leads/lead-message'
import { GoButton, Grid, Notebook, Sign, Talk } from './parts'
import { addDays, clock, courtColumns, monthName, monthShort, nextWeekday } from './escena-datos'
import { useActivateVoice, useGuideVoice } from './guide-voice'

/** Cada escena recibe en qué parte de sí misma está (`sub`) y cómo moverse dentro de ella. */
export type SceneNav = { sub: string; setSub: (sub: string) => void }

/* ───────── 1 · Perdés un turno ───────── */

const QUESTION = '¿Tenés cancha mañana a las 9?'

/** Lo que pasa según cómo reacciona. Las tres pierden el turno: ese es el golpe. */
const LOST = {
  contesto: {
    clock: '21:31',
    reply: 'Sí, te la guardo',
    nico: 'Uh, recién reservé en otra. Tenían un link.',
    gap: 'mañana',
  },
  manana: {
    clock: '08:15',
    reply: 'Buen día, sí tengo',
    nico: 'Ya reservé anoche en otra. Tenían un link.',
    gap: 'hoy',
  },
  nada: {
    clock: '21:31',
    reply: null,
    nico: 'Dejá, ya reservé en otra. Tenían un link.',
    gap: 'mañana',
  },
} as const

type LostKey = keyof typeof LOST

const isLost = (sub: string): sub is LostKey => sub in LOST

/** Si no toca nada en este rato, Nico reserva en otra mientras duda. */
const IDLE_MS = 9000

function longDate(today: Date | null): string {
  if (!today) return ' '
  return `${dayName(today.getDay())} ${today.getDate()} de ${monthName(today)}`
}

function Notice({ time, text, delay }: { time: string; text: string; delay: number }) {
  return (
    <div className="xp-notice" style={{ '--w': `${delay}s` } as CSSProperties}>
      <i aria-hidden>
        <WhatsappIcon />
      </i>
      <div>
        <b>
          Nico <span>{time}</span>
        </b>
        {text}
      </div>
    </div>
  )
}

function VoiceLink() {
  const { on, setOn } = useGuideVoice()
  const activate = useActivateVoice()
  return (
    <button
      type="button"
      className="xp-voicebar"
      data-on={on}
      onClick={() => (on ? setOn(false) : activate())}
    >
      {on ? <SpeakerHighIcon aria-hidden size={20} /> : <SpeakerSlashIcon aria-hidden size={20} />}
      <span className="xp-voicebar__txt">{on ? 'Voz activada' : 'Activar voz'}</span>
      <span className="xp-switch" aria-hidden />
    </button>
  )
}

export function Perder({
  today,
  nav,
  onNext,
}: {
  today: Date | null
  nav: SceneNav
  onNext: () => void
}) {
  const { on } = useGuideVoice()
  const { sub, setSub } = nav
  // El reloj vuelve a empezar si prende la voz: mientras escucha el saludo no está dudando.
  useEffect(() => {
    if (sub !== '') return
    const timer = setTimeout(() => setSub('nada'), IDLE_MS)
    return () => clearTimeout(timer)
  }, [sub, setSub, on])

  if (!isLost(sub)) {
    return (
      <div className="xp-scene">
        <div className="xp-show">
          <div className="xp-bigclock">21:30</div>
          <div className="xp-date">{longDate(today)}</div>
          <div className="xp-chat">
            <Notice time="ahora" text={QUESTION} delay={0.5} />
          </div>
        </div>
        <div className="xp-act">
          <p className="xp-kicker">Solo para complejos de fútbol</p>
          <h1 className="xp-title">Te escribieron a vos y a otras dos.</h1>
          <div className="xp-answers xp-answers--2">
            <button type="button" className="xp-btn" onClick={() => setSub('contesto')}>
              Le contesto
            </button>
            <button type="button" className="xp-btn" onClick={() => setSub('manana')}>
              Mañana lo veo
            </button>
          </div>
          <VoiceLink />
          <Link href="/register" className="xp-link">
            Prefiero crear mi cuenta solo
          </Link>
        </div>
      </div>
    )
  }

  const lost = LOST[sub]
  return (
    <div className="xp-scene">
      <div className="xp-show">
        <div className="xp-bigclock xp-bigclock--sm">{lost.clock}</div>
        <div className="xp-date">{sub === 'manana' ? 'Al otro día' : longDate(today)}</div>
        <div className="xp-chat">
          <Notice time="21:30" text={QUESTION} delay={0} />
          {lost.reply && (
            <div className="xp-mine">
              {lost.reply}
              <small>{lost.clock}</small>
            </div>
          )}
          <Notice time={lost.clock} text={lost.nico} delay={1} />
          <div className="xp-gap" style={{ '--w': '1.8s' } as CSSProperties}>
            Tu cancha, {lost.gap} 21:00 <b>Vacía</b>
          </div>
        </div>
      </div>
      <div className="xp-act xp-enter" style={{ '--w': '2.3s' } as CSSProperties}>
        <Talk state="cabeza" line="10-era-tuyo">
          Ese turno era tuyo. Se lo llevó otra cancha, y su dueño estaba durmiendo. Tiene un link y
          le reservan solos.
        </Talk>
        <GoButton onClick={onNext}>Quiero el mío</GoButton>
      </div>
    </div>
  )
}

/* ───────── 2 · Tus canchas ───────── */

export function Canchas({
  picked,
  nav,
  onPick,
}: {
  /** Lo que ya había elegido, para marcarlo si vuelve a esta pregunta. */
  picked?: LeadDraft['courts']
  nav: SceneNav
  onPick: (courts: NonNullable<LeadDraft['courts']>) => void
}) {
  const more = nav.sub === 'mas'
  const options = more ? (['5', '6', '7', '8+'] as const) : (['1', '2', '3', '4'] as const)
  return (
    <div className="xp-scene">
      <div className="xp-show">
        <Sign />
        <div className="xp-board" data-built="false">
          <Notebook />
        </div>
      </div>
      <div className="xp-act">
        <Talk state="habla" line="11-canchas">
          Armemos el tuyo. ¿Cuántas canchas tenés?
        </Talk>
        <div
          key={more ? 'mas' : 'menos'}
          className={`xp-answers xp-answers--4${more ? '' : ' xp-answers--big'}`}
        >
          {options.map((n) => (
            <button
              key={n}
              type="button"
              className="xp-btn xp-btn--num"
              aria-pressed={picked === n}
              onClick={() => onPick(n)}
            >
              {n}
            </button>
          ))}
        </div>
        <button type="button" className="xp-link" onClick={() => nav.setSub(more ? '' : 'mas')}>
          {more ? 'Tengo menos' : 'Tengo más'}
        </button>
      </div>
    </div>
  )
}

/* ───────── 3 · Tu horario ───────── */

const OPEN_HOURS = [8, 9, 10, 12, 14, 15, 16, 17, 18, 19, 20, 21]
const CLOSE_HOURS = [21, 22, 23, 0, 1, 2, 3, 4]

export function Horario({
  draft,
  nav,
  onDone,
}: {
  draft: LeadDraft
  nav: SceneNav
  onDone: (schedule: NonNullable<LeadDraft['schedule']>) => void
}) {
  // La apertura elegida viaja en `sub`: "Volver" desde el cierre vuelve a preguntarla.
  const open = /^\d{1,2}$/.test(nav.sub) ? Number(nav.sub) : null
  const cols = courtColumns(draft)
  const hours =
    open === null ? [18, 19, 20, 21, 22, 23] : openHours({ openHour: open, closeHour: 0 }).slice(-6)
  const pickClose = (closeHour: number) => {
    if (open === null) return
    const parsed = wizardScheduleSchema.safeParse({ openHour: open, closeHour })
    if (parsed.success) onDone(parsed.data)
  }
  // Lo que ya había elegido queda marcado si vuelve a esta pregunta.
  const saved = draft.schedule
  return (
    <div className="xp-scene">
      <div className="xp-show">
        <Sign />
        <div className="xp-board" data-built="true">
          <Grid cols={cols} hours={hours} />
        </div>
      </div>
      <div className="xp-act">
        <Talk state="habla" line={open === null ? '03-abre' : '04-cierra'}>
          {open === null
            ? 'Ahí están tus canchas. ¿A qué hora abrís?'
            : '¿Y hasta qué hora tenés turnos?'}
        </Talk>
        <div key={open === null ? 'abre' : 'cierra'} className="xp-answers xp-answers--4">
          {open === null
            ? OPEN_HOURS.map((h) => (
                <button
                  key={h}
                  type="button"
                  className="xp-btn xp-btn--num"
                  aria-label={`Abro a las ${h}`}
                  aria-pressed={saved?.openHour === h}
                  onClick={() => nav.setSub(String(h))}
                >
                  {h}
                </button>
              ))
            : CLOSE_HOURS.filter((h) => h <= 4 || h > open).map((h) => (
                <button
                  key={h}
                  type="button"
                  className="xp-btn xp-btn--num"
                  aria-label={h === 0 ? 'Hasta las 00, medianoche' : `Hasta las ${h}`}
                  aria-pressed={saved?.openHour === open && saved.closeHour === h}
                  onClick={() => pickClose(h)}
                >
                  {String(h).padStart(2, '0')}
                </button>
              ))}
        </div>
      </div>
    </div>
  )
}

/* ───────── 4 · Tu fijo ───────── */

const WEEK = [1, 2, 3, 4, 5, 6, 0]

/** `sub` del fijo: "" elige el día, "2" o "2-antes" la hora de ese día, "listo" ya lo cargó. */
function parseFixedSub(sub: string): { day: number; earlier: boolean } | null {
  const m = /^([0-6])(-antes)?$/.exec(sub)
  return m ? { day: Number(m[1]), earlier: Boolean(m[2]) } : null
}

function FixedDates({
  today,
  cols,
  day,
  fixed,
  free,
  onToggle,
}: {
  today: Date
  cols: number
  day: number | null
  fixed?: LeadFixed
  free: number | null
  onToggle: (row: number) => void
}) {
  const base = day === null ? null : nextWeekday(today, day)
  return (
    <div className="xp-board">
      <div className="xp-dates" style={{ '--cols': cols } as CSSProperties}>
        <span />
        {Array.from({ length: cols }, (_, c) => (
          <span key={c} className="xp-dates__h">
            Cancha {c + 1}
          </span>
        ))}
        {[0, 1, 2, 3].map((row) => {
          const date = base && addDays(base, row * 7)
          const isFree = free === row
          return [
            <span key={`d${row}`} className="xp-dates__d">
              {date && (
                <>
                  {dayName(date.getDay()).slice(0, 3)}
                  <b>
                    {date.getDate()} {monthShort(date)}
                  </b>
                </>
              )}
            </span>,
            ...Array.from({ length: cols }, (_, c) =>
              c === 0 && fixed ? (
                <button
                  key={`${row}-${c}`}
                  type="button"
                  className="xp-fx"
                  data-on={isFree ? 'no' : 'si'}
                  aria-pressed={isFree}
                  aria-label={
                    date
                      ? `${dayName(date.getDay())} ${date.getDate()}, ${isFree ? 'no vienen' : 'fijo'}`
                      : undefined
                  }
                  style={{ '--d': row } as CSSProperties}
                  onClick={() => onToggle(row)}
                >
                  {isFree ? 'Libre' : 'Fijo'}
                  <small>{isFree ? 'No vienen' : clock(fixed.hour)}</small>
                </button>
              ) : (
                <span key={`${row}-${c}`} className="xp-fx" />
              ),
            ),
          ]
        })}
      </div>
    </div>
  )
}

export function Fijo({
  draft,
  today,
  nav,
  onFixed,
  onNext,
}: {
  draft: LeadDraft
  today: Date
  nav: SceneNav
  onFixed: (fixed: LeadFixed) => void
  onNext: () => void
}) {
  const [free, setFree] = useState<number | null>(null)
  const cols = courtColumns(draft)
  const picking = parseFixedSub(nav.sub)

  if (nav.sub === 'listo' && draft.fixed) {
    const fixed = draft.fixed
    return (
      <div className="xp-scene">
        <div className="xp-show">
          <Sign />
          <FixedDates
            today={today}
            cols={cols}
            day={fixed.day}
            fixed={fixed}
            free={free}
            onToggle={(row) => setFree(free === row ? null : row)}
          />
          <p className="xp-hint">
            {free === null
              ? `¿Un ${dayName(fixed.day)} no vienen? Tocalo.`
              : 'Ese día queda libre. Los demás siguen igual.'}
          </p>
        </div>
        <div className="xp-act">
          <Talk state="festeja" line="14-fijo-listo">
            Listo. Ese turno no lo cargás nunca más.
          </Talk>
          <p className="xp-note">
            ¿Son muchos? Mandanos una foto del cuaderno y los cargamos nosotros.
          </p>
          <GoButton onClick={onNext}>Ahora que reserven solos</GoButton>
        </div>
      </div>
    )
  }

  if (picking) {
    const all = openHours(draft.schedule)
    // Los fijos suelen ser a la noche: primero las últimas horas, y "Antes" muestra el resto.
    const late = all.length > 8 ? all.slice(-7) : all
    const hours = picking.earlier ? all.slice(0, -7) : late
    const canGoEarlier = !picking.earlier && all.length > 8
    return (
      <div className="xp-scene">
        <div className="xp-show">
          <Sign />
          <FixedDates today={today} cols={cols} day={picking.day} free={null} onToggle={() => {}} />
        </div>
        <div className="xp-act">
          <Talk state="habla" line="13-fijo-hora">
            ¿Y a qué hora juegan?
          </Talk>
          <div key={picking.earlier ? 'antes' : 'hora'} className="xp-answers xp-answers--4">
            {hours.map((h) => (
              <button
                key={h}
                type="button"
                className="xp-btn xp-btn--num"
                aria-label={`A las ${clock(h)}`}
                aria-pressed={draft.fixed?.day === picking.day && draft.fixed.hour === h % 24}
                onClick={() => {
                  onFixed({ day: picking.day, hour: h % 24 })
                  nav.setSub('listo')
                }}
              >
                {String(h % 24).padStart(2, '0')}
              </button>
            ))}
            {canGoEarlier && (
              <button
                type="button"
                className="xp-btn"
                onClick={() => nav.setSub(`${picking.day}-antes`)}
              >
                Antes
              </button>
            )}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="xp-scene">
      <div className="xp-show">
        <Sign />
        <FixedDates today={today} cols={cols} day={null} free={null} onToggle={() => {}} />
      </div>
      <div className="xp-act">
        <Talk state="habla" line="12-fijo">
          La pregunta del millón. ¿Se pueden cargar los fijos? Decime uno tuyo.
        </Talk>
        <div key="dia" className="xp-answers xp-answers--4">
          {WEEK.map((d) => (
            <button
              key={d}
              type="button"
              className="xp-btn xp-btn--day"
              aria-label={dayName(d)}
              aria-pressed={draft.fixed?.day === d}
              onClick={() => nav.setSub(String(d))}
            >
              {dayName(d).slice(0, 3)}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
