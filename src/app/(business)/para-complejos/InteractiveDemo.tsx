'use client'

import { useState } from 'react'
import { track } from '@vercel/analytics'
import {
  ArrowCounterClockwiseIcon,
  ArrowRightIcon,
  CheckCircleIcon,
} from '@phosphor-icons/react/ssr'
import { formatArs } from '@/lib/format'
import { useLeadModal } from '../_components/LeadModalProvider'

type DemoTab = 'cliente' | 'grilla'

const DAYS = [
  { id: 'hoy', label: 'Hoy' },
  { id: 'manana', label: 'Mañana' },
  { id: 'jueves', label: 'Jueves' },
] as const

const HOURS = [
  { hour: '18:00', fixed: false },
  { hour: '19:00', fixed: false },
  { hour: '20:00', fixed: false },
  { hour: '21:00', fixed: true },
  { hour: '22:00', fixed: false },
  { hour: '23:00', fixed: false },
] as const

const DUE_AMOUNT_CENTS = 4_000_000
const BASE_CAJA_CENTS = 28_000_000

export function InteractiveDemo() {
  const modal = useLeadModal()
  const [tab, setTab] = useState<DemoTab>('cliente')

  // Estado de Tab 1: Cómo reserva tu cliente
  const [dayId, setDayId] = useState<(typeof DAYS)[number]['id']>('manana')
  const [selectedHour, setSelectedHour] = useState<string | null>(null)
  const [fixedNotice, setFixedNotice] = useState(false)
  const [booked, setBooked] = useState<{ day: string; hour: string } | null>(null)

  // Estado de Tab 2: Cómo lo ves vos (Grilla y Caja)
  const [dueOpen, setDueOpen] = useState(false)
  const [paidMethod, setPaidMethod] = useState<'Efectivo' | 'Mercado Pago' | null>(null)

  const registerInteraction = (whichTab: DemoTab, action: string) => {
    modal?.markDemoInteracted()
    track('complejos_demo_interact', {
      tab: whichTab,
      accion: action,
      ...(modal?.draft.origin && { origen: modal.draft.origin }),
    })
  }

  const activeDayLabel = DAYS.find((d) => d.id === dayId)?.label ?? 'Mañana'
  const cajaCents = paidMethod ? BASE_CAJA_CENTS + DUE_AMOUNT_CENTS : BASE_CAJA_CENTS

  return (
    <section id="demo" aria-labelledby="demo-title" className="pc-sec pc-sec--off pc-demo">
      <div className="pc-demo__wrap">
        <div className="lp-demo-head">
          <div>
            <p className="pc-eyebrow">Probalo acá mismo</p>
            <h2 id="demo-title" className="pc-h2 pc-chalk">
              Miralo en 10 segundos. Sin vueltas.
            </h2>
            <p className="pc-lead">
              Tocá cómo reserva un jugador desde tu link y cómo lo ves vos en la grilla y la caja.
            </p>
          </div>
          <div className="lp-tabs" role="tablist" aria-label="Vista de la prueba interactiva">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'cliente'}
              className="lp-tab"
              onClick={() => {
                setTab('cliente')
                registerInteraction('cliente', 'ver_tab')
              }}
            >
              Cómo reserva tu cliente
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'grilla'}
              className="lp-tab"
              onClick={() => {
                setTab('grilla')
                registerInteraction('grilla', 'ver_tab')
              }}
            >
              Cómo lo ves vos
            </button>
          </div>
        </div>

        <div className="lp-demo-shell glass-painted">
          {tab === 'cliente' ? (
            <div className="lp-demo-split">
              <div>
                <div className="lp-demo-bar">
                  <span className="lp-url-pill">
                    <i aria-hidden />
                    turnogol.app/tu-complejo
                  </span>
                  <span className="lp-tag">Ejemplo</span>
                </div>

                {!booked ? (
                  <>
                    <div className="lp-days" role="group" aria-label="Elegí un día">
                      {DAYS.map((d) => (
                        <button
                          key={d.id}
                          type="button"
                          className="lp-day-btn"
                          aria-pressed={dayId === d.id}
                          onClick={() => {
                            setDayId(d.id)
                            setSelectedHour(null)
                            setFixedNotice(false)
                            registerInteraction('cliente', 'dia')
                          }}
                        >
                          {d.label}
                        </button>
                      ))}
                    </div>

                    <div className="lp-slots" role="group" aria-label="Elegí un horario">
                      {HOURS.map((slot) => (
                        <button
                          key={slot.hour}
                          type="button"
                          className="lp-slot"
                          data-fixed={slot.fixed ? 'true' : undefined}
                          aria-pressed={selectedHour === slot.hour}
                          onClick={() => {
                            if (slot.fixed) {
                              setFixedNotice(true)
                              setSelectedHour(null)
                              registerInteraction('cliente', 'fijo_bloqueado')
                              return
                            }
                            setFixedNotice(false)
                            setSelectedHour(slot.hour)
                            registerInteraction('cliente', 'hora')
                          }}
                        >
                          <b>{slot.hour}</b>
                          <span>{slot.fixed ? 'Fijo' : 'Libre'}</span>
                        </button>
                      ))}
                    </div>

                    {fixedNotice && (
                      <p className="lp-demo-feedback" role="status">
                        Ese horario es de un turno fijo. Nadie se lo puede sacar desde el link.
                      </p>
                    )}

                    {selectedHour ? (
                      <div className="lp-demo-confirm">
                        <div>
                          <strong>
                            {activeDayLabel} · {selectedHour}
                          </strong>
                          <span>Cancha 2 · Pagás en el complejo</span>
                        </div>
                        <button
                          type="button"
                          className="lp-btn"
                          onClick={() => {
                            setBooked({ day: activeDayLabel, hour: selectedHour })
                            registerInteraction('cliente', 'reservar')
                          }}
                        >
                          Reservar
                        </button>
                      </div>
                    ) : (
                      <p className="mt-3 text-sm text-(--lp-body)">
                        Tocá cualquier horario libre (o probá tocar el fijo de las 21:00).
                      </p>
                    )}
                  </>
                ) : (
                  <div className="lp-demo-done">
                    <b>
                      <CheckCircleIcon size={20} weight="fill" aria-hidden />
                      ¡Reserva confirmada!
                    </b>
                    <p>
                      {booked.day} a las {booked.hour} en Cancha 2. El jugador no tuvo que esperar
                      que le contestes ni bajarse ninguna app.
                    </p>
                    <div className="mt-4 flex flex-wrap gap-2">
                      <button
                        type="button"
                        className="lp-btn"
                        onClick={() => modal?.openLeadModal({ source: 'demo' })}
                      >
                        Quiero mi link gratis
                        <ArrowRightIcon size={18} weight="bold" aria-hidden />
                      </button>
                      <button
                        type="button"
                        className="lp-btn lp-btn--ghost"
                        onClick={() => {
                          setBooked(null)
                          setSelectedHour(null)
                        }}
                      >
                        <ArrowCounterClockwiseIcon size={17} aria-hidden />
                        Probar otra hora
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <aside className="lp-demo-aside" aria-live="polite">
                <span className="lp-tag">Así lo recibís vos</span>
                {booked ? (
                  <>
                    <div className="lp-notif">
                      <span className="lp-notif__badge" aria-hidden>
                        TG
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="lp-notif__head">
                          Turno nuevo <span>recién</span>
                        </div>
                        <p className="lp-notif__body">
                          Nico reservó Cancha 2 · {booked.day} {booked.hour}
                        </p>
                      </div>
                    </div>
                    <h3>Y vos no tocaste nada.</h3>
                    <p>
                      La cancha se bloquea sola en la grilla y nadie más puede pedir esa hora. Si un
                      cliente prefiere escribirte por WhatsApp, lo anotás igual que siempre.
                    </p>
                  </>
                ) : (
                  <>
                    <h3>Tres toques y entra en tu grilla</h3>
                    <p>
                      En vez de contestar 20 mensajes preguntando horarios libres, le pasás tu link.
                      Tu horario fijo de las 21:00 ya aparece ocupado automáticamente.
                    </p>
                    <p>
                      <strong>Probá reservar una hora a la izquierda</strong> para ver cómo te llega
                      el aviso.
                    </p>
                  </>
                )}
              </aside>
            </div>
          ) : (
            <div className="lp-demo-split">
              <div>
                <div className="lp-demo-bar">
                  <strong className="text-base">Hoy · Grilla de la noche</strong>
                  <span className="lp-tag">Ejemplo</span>
                </div>

                <div className="lp-grid-board" role="region" aria-label="Grilla de ejemplo">
                  <span className="lp-grid-hd" />
                  <span className="lp-grid-hd">Cancha 1</span>
                  <span className="lp-grid-hd">Cancha 2</span>
                  <span className="lp-grid-hd">Cancha 3</span>

                  <span className="lp-grid-hr">19:00</span>
                  <span className="lp-cell lp-cell--ok">
                    <b>Online</b>
                    <small>Cobrado</small>
                  </span>
                  <span className="lp-cell lp-cell--fix">
                    <b>Los Pibes</b>
                    <small>Fijo</small>
                  </span>
                  <span className="lp-cell lp-cell--free">Libre</span>

                  <span className="lp-grid-hr">20:00</span>
                  {paidMethod ? (
                    <span className="lp-cell lp-cell--ok">
                      <b>El taller</b>
                      <small>{paidMethod}</small>
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="lp-cell lp-cell--due"
                      aria-pressed={dueOpen}
                      onClick={() => {
                        setDueOpen(true)
                        registerInteraction('grilla', 'abrir_no_cobrado')
                      }}
                    >
                      <b>El taller</b>
                      <small>No cobrado</small>
                    </button>
                  )}
                  <span className="lp-cell lp-cell--ok">
                    <b>Online</b>
                    <small>Cobrado</small>
                  </span>
                  <span className="lp-cell lp-cell--fix">
                    <b>La 12</b>
                    <small>Fijo</small>
                  </span>

                  <span className="lp-grid-hr">21:00</span>
                  <span className="lp-cell lp-cell--ok">
                    <b>Online</b>
                    <small>Cobrado</small>
                  </span>
                  <span className="lp-cell lp-cell--free">Libre</span>
                  <span className="lp-cell lp-cell--ok">
                    <b>Fede</b>
                    <small>Cobrado</small>
                  </span>
                </div>

                {dueOpen && !paidMethod && (
                  <div className="lp-pay-bar">
                    <p className="text-sm font-semibold">
                      El taller · Cancha 1 (20:00) · Falta cobrar {formatArs(DUE_AMOUNT_CENTS)}
                    </p>
                    <div className="lp-pay-actions">
                      <button
                        type="button"
                        className="lp-btn"
                        onClick={() => {
                          setPaidMethod('Efectivo')
                          setDueOpen(false)
                          registerInteraction('grilla', 'cobrar_efectivo')
                        }}
                      >
                        Cobrar en efectivo
                      </button>
                      <button
                        type="button"
                        className="lp-btn lp-btn--ghost"
                        onClick={() => {
                          setPaidMethod('Mercado Pago')
                          setDueOpen(false)
                          registerInteraction('grilla', 'cobrar_mp')
                        }}
                      >
                        Cobrar con Mercado Pago
                      </button>
                    </div>
                  </div>
                )}

                {!dueOpen && !paidMethod && (
                  <p className="mt-3 text-sm text-(--lp-body)">
                    Tocá el turno en rojo <strong>(No cobrado)</strong> para registrar el cobro en
                    un toque.
                  </p>
                )}
              </div>

              <aside className="lp-demo-aside" aria-live="polite">
                <span className="lp-tag">Caja en vivo desde tu celular</span>
                <div className="lp-hero-metrics">
                  <div className="lp-hero-metric">
                    <small>Caja hoy</small>
                    <b>{formatArs(cajaCents)}</b>
                  </div>
                  <div className="lp-hero-metric">
                    <small>Cantina</small>
                    <b>{formatArs(6_400_000)}</b>
                  </div>
                  <div
                    className={
                      paidMethod ? 'lp-hero-metric' : 'lp-hero-metric lp-hero-metric--alert'
                    }
                  >
                    <small>Sin cobrar</small>
                    <b>{paidMethod ? '0' : '1'}</b>
                  </div>
                </div>

                {paidMethod ? (
                  <>
                    <div className="lp-demo-done">
                      <b>
                        <CheckCircleIcon size={20} weight="fill" aria-hidden />
                        Cobro registrado ({paidMethod})
                      </b>
                      <p>
                        Sumó {formatArs(DUE_AMOUNT_CENTS)} a tu caja. También podés cobrar por
                        equipo o por jugador mezclando efectivo y transferencia.
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        className="lp-btn"
                        onClick={() => modal?.openLeadModal({ source: 'demo' })}
                      >
                        Probarlo en mi complejo
                        <ArrowRightIcon size={18} weight="bold" aria-hidden />
                      </button>
                      <button
                        type="button"
                        className="lp-btn lp-btn--ghost"
                        onClick={() => {
                          setPaidMethod(null)
                          setDueOpen(false)
                        }}
                      >
                        <ArrowCounterClockwiseIcon size={17} aria-hidden />
                        Reiniciar
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <h3>Un turno jugado sin cobrar salta a la vista</h3>
                    <p>
                      Tu encargado carga turnos, cobra y vende en la cantina con su usuario (sin ver
                      tus números del mes). Vos mirás cómo viene la noche desde tu casa.
                    </p>
                  </>
                )}
              </aside>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
