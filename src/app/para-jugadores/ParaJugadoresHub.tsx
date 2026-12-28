'use client'

import { useActionState, useEffect, useId, useRef, useState, useSyncExternalStore } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { track } from '@vercel/analytics'
import {
  ArrowRightIcon,
  CaretRightIcon,
  CheckCircleIcon,
  MagnifyingGlassIcon,
  XIcon,
} from '@phosphor-icons/react/ssr'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { SubmitButton } from '@/components/ui/submit-button'
import { ThemeButton } from '@/components/theme/ThemeButton'
import { parseLeadOrigin } from '@/modules/leads/lead-message'
import type { VenueRequestActionState } from './actions'

export type SubmitVenueRequestAction = (
  prevState: VenueRequestActionState,
  formData: FormData,
) => Promise<VenueRequestActionState>

const INITIAL_STATE: VenueRequestActionState = { status: 'idle' }

/** Envía un evento a Vercel Analytics esperando a que el script monte si hace falta. */
function trackWhenReady(name: string, props: Record<string, string>) {
  if (typeof window === 'undefined') return
  const send = () => track(name, props)
  if ((window as Window & { va?: unknown }).va) {
    send()
    return
  }
  let tries = 0
  const timer = window.setInterval(() => {
    tries += 1
    if ((window as Window & { va?: unknown }).va) {
      window.clearInterval(timer)
      send()
    } else if (tries >= 20) {
      window.clearInterval(timer)
    }
  }, 100)
}

const noop = () => () => {}

export function ParaJugadoresHub({
  rivalEnabled,
  submitVenueRequest,
}: {
  rivalEnabled: boolean
  submitVenueRequest: SubmitVenueRequestAction
}) {
  const [modalOpen, setModalOpen] = useState(false)
  const search = useSyncExternalStore(
    noop,
    () => window.location.search,
    () => '',
  )
  const origin = parseLeadOrigin(search)

  useEffect(() => {
    trackWhenReady('para_jugadores_vista', origin ? { origen: origin } : {})
  }, [origin])

  const trackClick = (destino: string) => {
    trackWhenReady('para_jugadores_clic', { destino, ...(origin ? { origen: origin } : {}) })
  }

  return (
    <div data-portal-glass className="pj">
      <div className="pj__shell">
        {/* Hero con foto real de cancha (noche en oscuro, tarde en claro) */}
        <div className="pj__hero">
          <Image
            src="/para-jugadores/noche.webp"
            alt=""
            fill
            priority
            sizes="(min-width: 768px) 460px, 100vw"
            className="hidden dark:block"
          />
          <Image
            src="/para-jugadores/dia.webp"
            alt=""
            fill
            priority
            sizes="(min-width: 768px) 460px, 100vw"
            className="dark:hidden"
          />
          <div className="pj__scrim" aria-hidden />

          <header className="pj__bar">
            <Link
              href="/"
              aria-label="TurnoGol"
              className="font-display text-[21px] leading-none font-black tracking-[-0.04em] text-white italic drop-shadow-[0_1px_6px_rgba(0,0,0,0.5)]"
            >
              TURNO<span className="text-[#34d399]">GOL</span>
            </Link>
            <div className="flex items-center gap-2">
              <ThemeButton className="size-11 border border-white/25 bg-[#020617]/50 text-white backdrop-blur-md hover:bg-[#020617]/70" />
              <Link
                href="/ingresar"
                onClick={() => trackClick('ingresar')}
                className="pj__pill-btn"
              >
                Ingresar
              </Link>
            </div>
          </header>

          <div className="pj__hero-copy">
            <h1 className="pj__title">
              La cancha está libre.
              <br />
              ¿Jugás?
            </h1>
            <p className="pj__lead">Creá tu cuenta gratis, reservá online y juntá a tu grupo.</p>
          </div>
        </div>

        {/* Bento Hub */}
        <main id="main-content" tabIndex={-1} className="pj__body">
          <div className="grid grid-cols-2 gap-2.5">
            {/* 1. Acción principal verde: Crear cuenta */}
            <Link
              href="/ingresar?next=%2Fexplorar"
              onClick={() => trackClick('crear_cuenta')}
              className="pj__cta col-span-2"
            >
              <div className="min-w-0 space-y-0.5">
                <span className="block text-[19px] leading-tight font-extrabold tracking-[-0.03em]">
                  Creá tu cuenta gratis
                </span>
                <span className="block text-[13px] leading-snug opacity-85">
                  Entrás en 10 segundos y sin contraseña.
                </span>
              </div>
              <span
                aria-hidden
                className="grid size-10 shrink-0 place-items-center rounded-full bg-black/15"
              >
                <ArrowRightIcon className="size-4.5" weight="bold" />
              </span>
            </Link>

            {/* 2. Buscar cancha */}
            <Link
              href="/explorar"
              onClick={() => trackClick('explorar')}
              className="pj__card flex min-h-[114px] flex-col justify-between rounded-[20px] p-3.5"
            >
              <span className="pj__icon-box" aria-hidden>
                <MagnifyingGlassIcon className="size-5" weight="bold" />
              </span>
              <div className="mt-2">
                <span className="block text-[15px] leading-tight font-bold tracking-[-0.02em] text-portal-ink">
                  Buscar cancha
                </span>
                <span className="mt-0.5 block text-[12px] leading-snug text-portal-soft">
                  Horarios libres hoy
                </span>
              </div>
            </Link>

            {/* 3. Jugador del día */}
            <Link
              href="/jugador-del-dia"
              onClick={() => trackClick('jugador_del_dia')}
              className="pj__card flex min-h-[114px] flex-col justify-between rounded-[20px] p-3.5"
            >
              <span className="flex gap-1" aria-hidden>
                <span className="pj__tile">?</span>
                <span className="pj__tile">?</span>
                <span className="pj__tile">?</span>
              </span>
              <div className="mt-2">
                <span className="block text-[15px] leading-tight font-bold tracking-[-0.02em] text-portal-ink">
                  Jugador del día
                </span>
                <span className="mt-0.5 block text-[12px] leading-snug text-portal-soft">
                  ¿Lo sacás en 6?
                </span>
              </div>
            </Link>

            {/* 4. RIVAL (solo cuando el flag global está prendido) */}
            {rivalEnabled && (
              <Link
                href="/rival"
                onClick={() => trackClick('rival')}
                className="pj__rival col-span-2"
              >
                <div className="min-w-0 space-y-0.5">
                  <span className="block text-[13px] font-black tracking-[-0.03em] text-[#19ff9c] italic">
                    RIVAL
                  </span>
                  <span className="block text-[14.5px] leading-tight font-bold">
                    Armá el partido o sumate a uno
                  </span>
                  <span className="block text-[12px] text-[#a9b5cf]">
                    Confirmados, equipos y partidos abiertos
                  </span>
                </div>
                <CaretRightIcon
                  className="size-4.5 shrink-0 text-[#19ff9c]"
                  weight="bold"
                  aria-hidden
                />
              </Link>
            )}
          </div>

          {/* Pedido de complejo favorito */}
          <button
            type="button"
            onClick={() => {
              trackClick('pedir_complejo_abrir')
              setModalOpen(true)
            }}
            className="pj__card flex min-h-[48px] w-full cursor-pointer items-center justify-between gap-2 rounded-2xl px-4 py-3 text-left text-[13px]"
          >
            <span className="text-portal-muted">¿Tu complejo favorito no está?</span>
            <span className="shrink-0 font-bold text-portal-green">Pedilo acá →</span>
          </button>
        </main>
      </div>

      {modalOpen && (
        <VenueRequestModal
          action={submitVenueRequest}
          origin={origin}
          onClose={() => setModalOpen(false)}
        />
      )}
    </div>
  )
}

function VenueRequestModal({
  action,
  origin,
  onClose,
}: {
  action: SubmitVenueRequestAction
  origin?: string
  onClose: () => void
}) {
  const id = useId()
  const [state, formAction] = useActionState(action, INITIAL_STATE)
  const firstInputRef = useRef<HTMLInputElement>(null)
  const sentTracked = useRef(false)

  useEffect(() => {
    firstInputRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  useEffect(() => {
    if (state.status === 'sent' && !sentTracked.current) {
      sentTracked.current = true
      trackWhenReady('para_jugadores_pedido_complejo', origin ? { origen: origin } : {})
    }
  }, [state.status, origin])

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={`${id}-title`}
      className="pj__backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="pj__sheet">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2
              id={`${id}-title`}
              className="text-[20px] leading-tight font-extrabold tracking-[-0.03em] text-portal-ink"
            >
              {state.status === 'sent' ? '¡Enviado!' : '¿Dónde jugás?'}
            </h2>
            <p className="mt-1 text-[13.5px] leading-snug text-portal-muted">
              {state.status === 'sent'
                ? `Anotamos a ${state.venueName}. Vamos a hablar con ellos para sumarlos.`
                : 'Pasános el complejo y hablamos con ellos para que puedas reservar online.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-full text-portal-muted hover:bg-portal-inner focus-visible:outline-2 focus-visible:outline-portal-green"
          >
            <XIcon className="size-5" weight="bold" aria-hidden />
          </button>
        </div>

        {state.status === 'sent' ? (
          <div className="mt-5 grid gap-4">
            <div className="flex items-center gap-3 rounded-2xl border border-portal-slot-line bg-portal-slot px-4 py-3 text-[14px] font-semibold text-portal-slot-ink">
              <CheckCircleIcon className="size-5 shrink-0" weight="fill" aria-hidden />
              <span>Pedido recibido. ¡Gracias por avisarnos!</span>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="h-12 w-full cursor-pointer rounded-full bg-portal-green text-[15px] font-bold text-portal-on-green"
            >
              Listo
            </button>
          </div>
        ) : (
          <form action={formAction} className="mt-4 grid gap-3" noValidate>
            <div className="grid gap-1.5">
              <Label
                htmlFor={`${id}-venue`}
                className="text-[13.5px] font-semibold text-portal-ink"
              >
                Nombre del complejo
              </Label>
              <Input
                ref={firstInputRef}
                id={`${id}-venue`}
                name="venueName"
                required
                maxLength={60}
                autoComplete="off"
                placeholder="Ej: La Cantera F5"
                defaultValue={state.status === 'error' ? state.values.venueName : undefined}
                className="pj__input placeholder:text-portal-soft placeholder:opacity-100"
              />
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-city`} className="text-[13.5px] font-semibold text-portal-ink">
                Localidad
              </Label>
              <Input
                id={`${id}-city`}
                name="city"
                required
                maxLength={60}
                autoComplete="off"
                placeholder="Ej: Rosario"
                defaultValue={state.status === 'error' ? state.values.city : undefined}
                className="pj__input placeholder:text-portal-soft placeholder:opacity-100"
              />
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-ig`} className="text-[13.5px] font-semibold text-portal-ink">
                Instagram del complejo{' '}
                <span className="font-normal text-portal-soft">(opcional)</span>
              </Label>
              <Input
                id={`${id}-ig`}
                name="instagram"
                maxLength={31}
                autoCapitalize="none"
                autoComplete="off"
                placeholder="@complejo"
                defaultValue={state.status === 'error' ? state.values.instagram : undefined}
                className="pj__input placeholder:text-portal-soft placeholder:opacity-100"
              />
            </div>

            {state.status === 'error' && (
              <p role="alert" className="text-[13.5px] font-semibold text-portal-bad">
                {state.message}
              </p>
            )}

            <SubmitButton
              variant="pill"
              size="pill"
              className="mt-1 w-full disabled:opacity-100"
              pendingLabel="Enviando…"
            >
              Enviar
            </SubmitButton>
          </form>
        )}
      </div>
    </div>
  )
}
