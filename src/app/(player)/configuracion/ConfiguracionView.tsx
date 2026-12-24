'use client'

import Link from 'next/link'
import { useState, useEffect, useRef } from 'react'
import { Sheet } from '@/components/ui/sheet'
import { GlassSheetContent } from '@/components/ui/glass-sheet'
import {
  SignOutIcon,
  UserIcon,
  CameraIcon,
  BellSimpleIcon,
  ShieldCheckIcon,
  MapPinIcon,
  PencilSimpleIcon,
  CircleHalfIcon,
  CheckCircleIcon,
  ClockIcon,
  ArrowUpRightIcon,
  CaretRightIcon,
} from '@phosphor-icons/react/ssr'
import { Logo } from '@/components/ui/logo'
import type { NextPlayerBooking } from '@/modules/bookings/booking.player-list'
import { formatLabel } from '@/components/public/courtFacets'
import './account.css'
import {
  PlayerPhotoField,
  type PhotoRemoveAction,
  type PhotoUploadAction,
} from '@/components/rival/PlayerPhotoField'
import { buttonVariants } from '@/components/ui/button'
import ThemeToggle from '@/components/theme/ThemeToggle'
import { initials } from '@/lib/format'
import { cn } from '@/lib/utils'
import '@/components/booking/reserva.css'
import '@/components/world/portal-app.css'
import ActivityStats from './ActivityStats'
import { DataExportButton } from './DataExportButton'
import FavoritesList, { type FavoriteRow } from './FavoritesList'
import { ProfileForm } from './ProfileForm'
import RivalAlertsList, { type RivalAlertRow, type UnsubscribeAlertAction } from './RivalAlertsList'
import type { UpdateProfileResult } from './actions'

type ProfileValues = {
  firstName: string
  lastName: string
  phone: string
  preferredArea: string
}

/** Foto de RIVAL: solo se pasa con RIVAL prendido y storage configurado. Las actions entran por prop. */
type RivalPhotoProps = {
  url: string | null
  uploadAction: PhotoUploadAction
  removeAction: PhotoRemoveAction
}

/** Los avisos por mail de RIVAL: solo con RIVAL prendido. La action entra por prop. */
type RivalAlertsProps = {
  alerts: RivalAlertRow[]
  unsubscribeAction: UnsubscribeAlertAction
}

function BookingTicket({ booking: b }: { booking: NextPlayerBooking }) {
  const confirmed = b.status === 'confirmed'
  const date = new Date(b.startsOn + 'T12:00:00Z')
  const part = (field: 'weekday' | 'month') =>
    date.toLocaleDateString('es-AR', { [field]: 'short', timeZone: 'UTC' }).replace('.', '')
  return (
    <Link
      href={'/mis-reservas#reserva-' + b.id + '-cuando'}
      className={cn('acct-ticket', !confirmed && 'acct-ticket--wait')}
    >
      <time dateTime={b.startsOn}>
        {part('weekday')}
        <strong>{date.getUTCDate()}</strong>
        {part('month')}
      </time>
      <span className="acct-info">
        {/* Mismas palabras que /mis-reservas y el panel (`status-visual.ts`). */}
        <span>
          {confirmed ? (
            <>
              <CheckCircleIcon weight="fill" aria-hidden />
              Confirmada
            </>
          ) : (
            <>
              <ClockIcon aria-hidden />
              Esperando seña
            </>
          )}
        </span>
        <strong>
          {b.time.slice(0, 5)} <small>h</small>
        </strong>
        <b>{b.venue}</b>
        {b.court} · {formatLabel(b.format)}
        {!confirmed && <em>Todavía no está confirmada</em>}
      </span>
      <ArrowUpRightIcon aria-hidden />
    </Link>
  )
}
const tabs = ['Resumen', 'Favoritos', 'Ajustes'] as const
type Tab = (typeof tabs)[number]

const panels = {
  'tus-datos': 'Editar perfil',
  foto: 'Foto de Rival',
  'avisos-de-partidos': 'Avisos de partidos',
  tema: 'Apariencia',
  'mis-datos': 'Privacidad y cuenta',
}
type Panel = keyof typeof panels
function isPanel(id: string): id is Panel {
  return Object.hasOwn(panels, id)
}
export function ConfiguracionView({
  profile,
  nextBooking,
  email,
  favorites,
  activity,
  updateProfileAction,
  signOutAction,
  rivalPhoto,
  rivalAlerts,
}: {
  profile: ProfileValues
  nextBooking?: NextPlayerBooking | null
  email: string
  favorites: FavoriteRow[]
  activity: { played: number; venues: number; streakWeeks: number }
  updateProfileAction: (
    prevState: UpdateProfileResult,
    formData: FormData,
  ) => Promise<UpdateProfileResult>
  signOutAction: () => Promise<void>
  /** Sin este prop no hay tarjeta "Tu perfil en RIVAL" (RIVAL apagado o sin storage). */
  rivalPhoto?: RivalPhotoProps
  /** Sin este prop no hay "Avisos de partidos" (RIVAL apagado). */
  rivalAlerts?: RivalAlertsProps
}) {
  const fullName = `${profile.firstName} ${profile.lastName}`.trim()

  const [tab, setTab] = useState<Tab>('Resumen')
  const [panel, setPanel] = useState<Panel | null>(null)
  const trigger = useRef<HTMLElement | null>(null)
  const photoEnabled = Boolean(rivalPhoto)
  const alertsEnabled = Boolean(rivalAlerts)
  useEffect(() => {
    function navigate() {
      const id = window.location.hash.slice(1)
      setTab(id === 'favoritos' ? 'Favoritos' : isPanel(id) ? 'Ajustes' : 'Resumen')
      if ((id === 'foto' && !photoEnabled) || (id === 'avisos-de-partidos' && !alertsEnabled))
        return
      setPanel(isPanel(id) ? id : null)
    }
    navigate()
    window.addEventListener('hashchange', navigate)
    return () => window.removeEventListener('hashchange', navigate)
  }, [photoEnabled, alertsEnabled])
  function clearHash() {
    if (window.location.hash)
      window.history.replaceState(null, '', window.location.pathname + window.location.search)
  }
  function open(key: Panel) {
    trigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setPanel(key)
  }
  const options = [
    { id: 'tus-datos', Icon: UserIcon },
    ...(rivalPhoto ? [{ id: 'foto' as const, Icon: CameraIcon }] : []),
    ...(rivalAlerts ? [{ id: 'avisos-de-partidos' as const, Icon: BellSimpleIcon }] : []),
    { id: 'mis-datos', Icon: ShieldCheckIcon },
  ] as const
  return (
    <div className="acct">
      <header className="acct-hero">
        <div className="acct-bar">
          <Link href="/" aria-label="TurnoGol, inicio">
            <Logo textClassName="text-white" accentClassName="text-emerald-300" />
          </Link>
          <button type="button" onClick={() => open('tema')} aria-label="Apariencia">
            <CircleHalfIcon aria-hidden />
          </button>
        </div>
        <div className="acct-player">
          <span className="acct-face" aria-hidden>
            {rivalPhoto?.url ? (
              // eslint-disable-next-line @next/next/no-img-element -- foto de perfil ya optimizada por RIVAL
              <img src={rivalPhoto.url} alt="" />
            ) : (
              initials(profile.firstName, profile.lastName)
            )}
          </span>
          <div className="min-w-0">
            <h1 className="sr-only">Mi cuenta</h1>
            <b>{fullName}</b>
            {profile.preferredArea && (
              <span>
                <MapPinIcon aria-hidden />
                {profile.preferredArea}
              </span>
            )}
          </div>
          <button type="button" onClick={() => open('tus-datos')} aria-label="Editar perfil">
            <PencilSimpleIcon aria-hidden />
          </button>
        </div>
      </header>
      <div className="acct-tabs" role="group" aria-label="Secciones de mi cuenta">
        {tabs.map((name) => (
          <button
            key={name}
            type="button"
            aria-pressed={name === tab}
            onClick={() => {
              clearHash()
              setTab(name)
            }}
          >
            {name}
          </button>
        ))}
      </div>
      <div className="acct-body">
        <div hidden={tab !== 'Resumen'}>
          <div className="acct-title">
            <h2>Próxima reserva</h2>
            <Link href="/mis-reservas">
              Ver todas <CaretRightIcon aria-hidden />
            </Link>
          </div>
          {nextBooking ? (
            <BookingTicket booking={nextBooking} />
          ) : (
            <div className="acct-empty">
              No tenés reservas próximas.
              <Link href="/explorar">
                Buscar cancha <ArrowUpRightIcon aria-hidden />
              </Link>
            </div>
          )}
          <ActivityStats {...activity} />
        </div>
        <div hidden={tab !== 'Favoritos'}>
          <FavoritesList favorites={favorites} />
        </div>

        <div hidden={tab !== 'Ajustes'}>
          {options.map(({ id, Icon }) => (
            <button type="button" className="acct-row" key={id} onClick={() => open(id)}>
              <Icon aria-hidden />
              {panels[id]}
              <CaretRightIcon aria-hidden />
            </button>
          ))}
          <form action={signOutAction}>
            <button type="submit" className="acct-row">
              <SignOutIcon aria-hidden />
              Salir
            </button>
          </form>
        </div>
      </div>
      <Sheet
        open={panel !== null}
        onOpenChange={(value) => {
          if (!value) {
            setPanel(null)
            clearHash()
          }
        }}
      >
        <GlassSheetContent
          title={panel ? panels[panel] : ''}
          onCloseAutoFocus={(e) => {
            if (trigger.current) {
              e.preventDefault()
              trigger.current.focus()
              trigger.current = null
            }
          }}
        >
          <div className="rv-stack gap-4" data-portal-fields>
            {panel === 'tus-datos' && (
              <section id="tus-datos" className="rv-stack gap-3">
                <div>
                  <b className="break-all">{email}</b>
                  <p className="rv-small">El email no se puede cambiar.</p>
                </div>
                <ProfileForm defaultValues={profile} action={updateProfileAction} />
                <p className="rv-small">
                  Te mandamos siempre un mail cuando se confirma o se cancela una reserva, cuando
                  cambia el horario y cuando se vence la seña.
                </p>
              </section>
            )}
            {panel === 'foto' && rivalPhoto && (
              <section className="rv-stack gap-3">
                <PlayerPhotoField
                  url={rivalPhoto.url}
                  initials={initials(profile.firstName, profile.lastName)}
                  uploadAction={rivalPhoto.uploadAction}
                  removeAction={rivalPhoto.removeAction}
                />
                <p className="rv-small">
                  Tu foto la ve quien tenga el link de un partido tuyo y haya iniciado sesión, y el
                  organizador. Podés quitarla cuando quieras.
                </p>
              </section>
            )}
            {panel === 'avisos-de-partidos' && rivalAlerts && (
              <RivalAlertsList
                alerts={rivalAlerts.alerts}
                unsubscribeAction={rivalAlerts.unsubscribeAction}
              />
            )}
            {panel === 'tema' && <ThemeToggle variant="glass" />}
            {panel === 'mis-datos' && (
              <>
                <section id="mis-datos" className="rv-stack gap-3">
                  <h2 className="sr-only">Tus datos personales</h2>
                  <p className="rv-sub">
                    Bajá una copia de lo que guardamos de vos en TurnoGol: tu perfil, tus reservas y
                    tus pagos.
                  </p>
                  <DataExportButton />
                  <p className="rv-small">Es tu derecho de acceso, según la Ley 25.326.</p>
                </section>
                <section className="rv-stack gap-3">
                  <p className="rv-small">Si ya no vas a usar TurnoGol, podés borrar tu cuenta.</p>
                  <Link
                    href="/eliminar-cuenta"
                    className={cn(
                      buttonVariants({ variant: 'pill-link', size: 'pill-sm' }),
                      'justify-self-start border-portal-bad-line bg-portal-bad-bg text-portal-bad',
                    )}
                  >
                    Eliminar la cuenta
                  </Link>
                </section>
              </>
            )}
          </div>
        </GlassSheetContent>
      </Sheet>
    </div>
  )
}
