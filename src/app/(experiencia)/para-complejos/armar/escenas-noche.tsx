'use client'

import { useState, type CSSProperties } from 'react'
import type { LeadDraft } from '@/modules/leads/lead.schema'
import { dayName, openHours } from '@/modules/leads/lead-message'
import { Mascot } from './Mascot'
import { useGuideLine } from './guide-voice'
import type { SceneNav } from './escenas-armar'
import { GoButton, Grid, OwnerVoice, Talk } from './parts'
import { addDays, clock, courtColumns, nextWeekday, saidHour, type Slot } from './escena-datos'

/* ───────── 5 · Ahora sos Nico ───────── */

/**
 * `sub` de Nico: "" es su WhatsApp, "dia-N" la página de reservas en el día N (desde hoy),
 * "hora-N-H" con la hora H elegida y "entro-N-H" el turno ya reservado.
 */
function parseNicoSub(
  sub: string,
): { stage: 'dia' | 'hora' | 'entro'; offset: number; hour: number } | null {
  const m = /^(dia|hora|entro)-(\d{1,2})(?:-(\d{1,2}))?$/.exec(sub)
  if (!m) return null
  const stage = m[1] === 'dia' ? 'dia' : m[1] === 'hora' ? 'hora' : 'entro'
  return { stage, offset: Number(m[2]), hour: m[3] === undefined ? -1 : Number(m[3]) }
}

function Taps({ done }: { done: number }) {
  return (
    <div className="xp-taps">
      {[1, 2, 3].map((i) => (
        <i key={i} data-on={i <= done ? 'true' : undefined} />
      ))}
      {['Son tres toques', 'Va uno', 'Van dos'][done]}
    </div>
  )
}

function Celebrate() {
  const speaking = useGuideLine('18-no-tocaste')
  return (
    <div className="xp-fest xp-enter" style={{ '--w': '1.1s' } as CSSProperties}>
      <Mascot state={speaking ? 'habla' : 'festeja'} size={84} />
      <h2 className="xp-title">
        Y vos no tocaste <em>nada</em>.
      </h2>
    </div>
  )
}

export function Nico({
  draft,
  today,
  nav,
  onBooked,
  onNext,
}: {
  draft: LeadDraft
  today: Date
  nav: SceneNav
  onBooked: (weekday: number) => void
  onNext: () => void
}) {
  const [refused, setRefused] = useState(false)
  const fixed = draft.fixed ?? { day: 2, hour: 21 }
  const all = openHours(draft.schedule)
  const fixedHour = all.find((h) => h % 24 === fixed.hour) ?? fixed.hour
  const fixedDate = nextWeekday(today, fixed.day)
  const daysAhead = Math.round((fixedDate.getTime() - today.getTime()) / 86_400_000)
  const firstOffset = Math.max(0, daysAhead - 2)
  const pick = parseNicoSub(nav.sub)

  if (!pick) {
    return (
      <div className="xp-scene">
        <div className="xp-show">
          <Taps done={0} />
          <div className="xp-wa">
            <div className="xp-wa__top">
              <i aria-hidden>TG</i>
              <div>
                Tu complejo
                <small>Tu WhatsApp de siempre</small>
              </div>
            </div>
            <div className="xp-wa__b">
              <div className="xp-out">
                ¿Tenés cancha el {dayName(fixed.day)} {saidHour(fixedHour)}?<small>21:30</small>
              </div>
              <div className="xp-reply">
                <p>¡Hola! Elegí tu horario y reservá acá.</p>
                <button
                  type="button"
                  className="xp-wlink"
                  onClick={() => nav.setSub(`dia-${daysAhead}`)}
                >
                  <b>Reservar cancha</b>
                  <span>turnogol.app/tu-complejo</span>
                </button>
                <div className="xp-auto">Respuesta automática, 21:30</div>
              </div>
            </div>
          </div>
        </div>
        <div className="xp-act">
          <Talk state="habla" line="15-sos-nico">
            Ahora sos Nico, el que te escribió. Reservá un turno.
          </Talk>
        </div>
      </div>
    )
  }

  const date = addDays(today, pick.offset)
  const label = `${dayName(date.getDay())} ${date.getDate()}`

  if (pick.stage === 'entro') {
    return (
      <div className="xp-scene">
        <div className="xp-show">
          <div className="xp-phone">
            <div className="xp-bigclock xp-bigclock--sm">21:30</div>
            <div className="xp-date">Tu celular</div>
            <div className="xp-notice" data-app="tg" style={{ '--w': '0.4s' } as CSSProperties}>
              <i aria-hidden>TG</i>
              <div>
                <b>
                  Turno nuevo <span>ahora</span>
                </b>
                Nico, {label} a las {clock(pick.hour)}, Cancha 1
              </div>
            </div>
          </div>
          <Celebrate />
        </div>
        <div className="xp-act">
          <OwnerVoice moment="reserva" delay={2}>
            Yo pensaba que mis clientes no iban a reservar por una página ni locos. Son medio duros
            con la tecnología. Y nada que ver, aprietan tres botones y listo.
          </OwnerVoice>
          <p className="xp-fact xp-enter" style={{ '--w': '2.5s' } as CSSProperties}>
            El día que publicó su link le entraron <b>9 reservas</b>. Hoy siente que le entran más
            turnos que antes.
          </p>
          <p className="xp-fact xp-enter xp-fact--last" style={{ '--w': '2.8s' } as CSSProperties}>
            ¿Y el que no quiere saber nada? Te escribe como siempre y lo anotás vos.
          </p>
          <GoButton onClick={onNext}>Seguir</GoButton>
        </div>
      </div>
    )
  }

  const selectedFixedDay = date.getDay() === fixed.day
  const start = Math.max(all[0] ?? 17, Math.min(fixedHour - 3, (all.at(-1) ?? 23) + 1 - 6))
  const hours = all.filter((h) => h >= start && h < start + 6)
  const days = [0, 1, 2, 3, 4].map((i) => firstOffset + i)
  return (
    <div className="xp-scene">
      <div className="xp-show">
        <Taps done={pick.stage === 'hora' ? 2 : 1} />
        <div className="xp-web">
          <div className="xp-web__url">turnogol.app/tu-complejo</div>
          <div className="xp-web__b">
            <h2>Elegí tu horario</h2>
            <div className="xp-days">
              {days.map((offset) => {
                const d = addDays(today, offset)
                return (
                  <button
                    key={offset}
                    type="button"
                    className="xp-day"
                    aria-pressed={offset === pick.offset}
                    onClick={() => {
                      setRefused(false)
                      nav.setSub(`dia-${offset}`)
                    }}
                  >
                    {dayName(d.getDay()).slice(0, 3)}
                    <b>{d.getDate()}</b>
                  </button>
                )
              })}
            </div>
            <div className="xp-hours">
              {hours.map((h) => {
                const full = selectedFixedDay && h === fixedHour
                return (
                  <button
                    key={`${pick.offset}-${h}`}
                    type="button"
                    className="xp-hourbtn"
                    data-full={full ? 'true' : undefined}
                    data-no={full && refused ? 'true' : undefined}
                    aria-pressed={pick.stage === 'hora' && h === pick.hour}
                    aria-label={`${clock(h)}, ${full ? 'ocupado' : 'libre'}`}
                    onClick={() => {
                      if (full) {
                        setRefused(true)
                        nav.setSub(`dia-${pick.offset}`)
                        return
                      }
                      setRefused(false)
                      nav.setSub(`hora-${pick.offset}-${h}`)
                    }}
                  >
                    <b>{clock(h)}</b>
                    <span>{full ? 'Ocupado' : 'Libre'}</span>
                  </button>
                )
              })}
            </div>
            {pick.stage === 'hora' ? (
              <div className="xp-checkout">
                <div>
                  <b>
                    {label}, {clock(pick.hour)}
                  </b>
                  <span>Cancha 1. Pagás en el complejo.</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onBooked(date.getDay())
                    nav.setSub(`entro-${pick.offset}-${pick.hour}`)
                  }}
                >
                  Reservar
                </button>
              </div>
            ) : (
              <p className="xp-wait">Tocá una hora libre</p>
            )}
          </div>
        </div>
      </div>
      <div className="xp-act">
        {refused ? (
          <Talk state="cabeza" line="17-es-tu-fijo" size={78}>
            Esa no se puede. Es de tu fijo y nadie se la saca.
          </Talk>
        ) : (
          <Talk state="habla" line="16-elegi-hora" size={78}>
            Elegí la hora. La de tu fijo ya está ocupada.
          </Talk>
        )}
      </div>
    </div>
  )
}

/* ───────── 6 · Se bajó uno (RIVAL) ───────── */

const SHIRT = 'M13 3 4 8l3 9 4-2v18h18V15l4 2 3-9-9-5c-2 4-12 4-14 0Z'

/** Nombre, posición en la cancha (en %) y equipo. El quinto es el que se baja. */
const PLAYERS: [string, number, number, 0 | 1][] = [
  ['Nico', 50, 91, 0],
  ['Fede', 20, 78, 0],
  ['Juli', 80, 78, 0],
  ['Tano', 32, 64, 0],
  ['', 68, 64, 0],
  ['Pela', 50, 10, 1],
  ['Lucho', 20, 23, 1],
  ['Dani', 80, 23, 1],
  ['Santi', 32, 37, 1],
  ['Rama', 68, 37, 1],
]

function Shirt({ color, missing }: { color: string; missing?: boolean }) {
  return missing ? (
    <svg viewBox="0 0 40 36" aria-hidden>
      <path
        d={SHIRT}
        fill="rgba(0,0,0,.25)"
        stroke="#fff"
        strokeWidth="2.5"
        strokeDasharray="4 3"
      />
      <text x="20" y="26" textAnchor="middle" fontSize="16" fontWeight="900" fill="#fff">
        ?
      </text>
    </svg>
  ) : (
    <svg viewBox="0 0 40 36" aria-hidden>
      <path d={SHIRT} fill={color} stroke="#1c1917" strokeWidth="2" />
    </svg>
  )
}

export function Rival({
  weekday,
  nav,
  onNext,
}: {
  weekday: number
  nav: SceneNav
  onNext: () => void
}) {
  const ok = nav.sub === 'juega'
  return (
    <div className="xp-scene">
      <div className="xp-show">
        <div className="xp-row">
          <span className="xp-cap">
            {dayName(weekday)}, {ok ? '18:25' : '18:10'}
          </span>
          <span className="xp-rival">
            RIVAL <small>incluido con TurnoGol</small>
          </span>
        </div>
        {!ok && (
          <p className="xp-from">
            <b>Nico</b>
            <br />
            Se nos bajó uno. Si no consigo otro, te cancelo el turno.
          </p>
        )}
        <div
          className="xp-pitch"
          role="img"
          aria-label={ok ? 'Son 10 jugadores' : 'Son 9 jugadores'}
        >
          {PLAYERS.map(([name, x, y, team], i) => {
            const gone = i === 4
            return (
              <div
                key={`${x}-${y}`}
                className="xp-player"
                data-missing={gone && !ok ? 'true' : undefined}
                data-new={gone && ok ? 'true' : undefined}
                style={{ left: `${x}%`, top: `${y}%` }}
              >
                <Shirt color={team ? '#fde68a' : '#4ade80'} missing={gone && !ok} />
                {gone ? (ok ? 'Mati' : 'Falta 1') : name}
              </div>
            )
          })}
          <div className="xp-count" data-ok={ok ? 'true' : undefined}>
            {ok ? 'Son 10. Se juega.' : 'Son 9'}
          </div>
        </div>
      </div>
      <div className="xp-act">
        {ok ? (
          <Talk state="festeja" line="20-se-juega">
            Se juega. En tu cancha. Y vos no tocaste nada.
          </Talk>
        ) : (
          <Talk state="cabeza" line="19-se-bajo">
            Seguís siendo Nico. Se bajó uno a último momento y se quedan sin partido.
          </Talk>
        )}
        {ok ? (
          <GoButton onClick={onNext}>Seguir</GoButton>
        ) : (
          <button type="button" className="xp-btn xp-btn--go" onClick={() => nav.setSub('juega')}>
            Publicar que falta uno
          </button>
        )}
      </div>
    </div>
  )
}

/* ───────── 7 · Tu casa ───────── */

const NAMES = ['Los Pibes', 'Fede', 'La 12', 'Martín', 'Veteranos', 'Nico', 'Taller', 'Juli']

function homeSlot(c: number, r: number): Slot {
  const k = (c * 3 + r * 2) % 5
  const kind = k < 2 ? 'turno' : k < 4 ? 'fijo' : 'libre'
  return kind === 'libre' ? { kind } : { kind, name: NAMES[(c * 3 + r) % NAMES.length] }
}

export function Casa({ draft, onNext }: { draft: LeadDraft; onNext: () => void }) {
  return (
    <div className="xp-scene">
      <div className="xp-show">
        <div className="xp-row">
          <span>Tu casa, 21:30</span>
          <span className="xp-tag">Ejemplo</span>
        </div>
        <div className="xp-board xp-board--caja" data-built="true">
          <Grid cols={courtColumns(draft)} hours={[19, 20, 21, 22, 23]} slot={homeSlot} />
          <span
            className="xp-who"
            style={{ left: '34%', top: '12.5%', '--w': '1s' } as CSSProperties}
          >
            Cami cobró
          </span>
          <span
            className="xp-who xp-who--b"
            style={{ left: '34%', top: '44.5%', '--w': '1.8s' } as CSSProperties}
          >
            Leo cobró
          </span>
          <div className="xp-card">
            <div className="xp-card__title">La caja de hoy</div>
            <div className="xp-bars">
              <div className="xp-bar">
                Turnos <i style={{ '--w': '78%' } as CSSProperties} />
              </div>
              <div className="xp-bar">
                Cantina <i data-tone="b" style={{ '--w': '58%' } as CSSProperties} />
              </div>
            </div>
          </div>
        </div>
      </div>
      <div className="xp-act">
        <OwnerVoice moment="caja">
          Yo no tenía idea de cuánta plata hacía el complejo. Cuando lo vi todo junto no lo podía
          creer.
        </OwnerVoice>
        <Talk state="habla" line="21-tu-casa">
          Tu gente carga todo, cada uno con su usuario. Vos mirás desde tu casa.
        </Talk>
        <GoButton onClick={onNext}>Seguir</GoButton>
      </div>
    </div>
  )
}
