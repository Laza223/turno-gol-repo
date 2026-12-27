'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, useTransition, type CSSProperties } from 'react'
import {
  BellSimpleIcon,
  CameraIcon,
  CaretRightIcon,
  CircleHalfIcon,
  IdentificationCardIcon,
  MapPinIcon,
  PencilSimpleIcon,
  ScrollIcon,
  ShieldCheckIcon,
  SignOutIcon,
  UserIcon,
  UserMinusIcon,
} from '@phosphor-icons/react/ssr'
import {
  PlayerPhotoField,
  type PhotoRemoveAction,
  type PhotoUploadAction,
} from '@/components/rival/PlayerPhotoField'
import ThemeToggle from '@/components/theme/ThemeToggle'
import { Button, buttonVariants } from '@/components/ui/button'
import { GlassSheetContent } from '@/components/ui/glass-sheet'
import { Sheet } from '@/components/ui/sheet'
import { initials } from '@/lib/format'
import { cn } from '@/lib/utils'
import { POSITION_LABEL } from '@/modules/rival/card-display'
import type { ProfilePosition } from '@/modules/rival/matchday.schema'
import type { BlockedPerson } from '@/modules/rival/safety.types'
import { DataExportButton } from '../configuracion/DataExportButton'
import FavoritesList, { type FavoriteRow } from '../configuracion/FavoritesList'
import { ProfileForm } from '../configuracion/ProfileForm'
import RivalAlertsList, {
  type RivalAlertRow,
  type UnsubscribeAlertAction,
} from '../configuracion/RivalAlertsList'
import type { UpdateProfileResult } from '../configuracion/actions'
import type { UnblockPersonAction } from '../rival/safety-actions'
import { GlassShareCardSheet } from './GlassShareCardSheet'
import '@/components/booking/reserva.css'
import '@/components/world/portal-app.css'
import './perfil.css'

type ProfileValues = {
  firstName: string
  lastName: string
  phone: string
  preferredArea: string
}

type RivalPhotoProps = {
  url: string | null
  uploadAction: PhotoUploadAction
  removeAction: PhotoRemoveAction
}

type RivalAlertsProps = {
  alerts: RivalAlertRow[]
  unsubscribeAction: UnsubscribeAlertAction
}

type RivalCardSummary = {
  nickname: string
  position: ProfilePosition | null
  hasPhoto: boolean
}

type Panel = 'editar' | 'avisos' | 'tema' | 'privacidad'

const PANEL_TITLE: Record<Panel, string> = {
  editar: 'Editar mis datos',
  avisos: 'Avisos de partidos',
  tema: 'Apariencia',
  privacidad: 'Privacidad y cuenta',
}

const rise = (i: number) => ({ '--i': Math.min(i, 10) }) as CSSProperties

function hashToPanel(hash: string): Panel | null {
  switch (hash) {
    case 'tus-datos':
    case 'foto':
      return 'editar'
    case 'avisos-de-partidos':
      return 'avisos'
    case 'tema':
      return 'tema'
    case 'privacidad':
    case 'mis-datos':
      return 'privacidad'
    default:
      return null
  }
}

function BlockedList({
  initialBlocked,
  unblockAction,
}: {
  initialBlocked: BlockedPerson[]
  unblockAction?: UnblockPersonAction
}) {
  const router = useRouter()
  const [items, setItems] = useState(initialBlocked)
  const [error, setError] = useState<string | null>(null)
  const [pendingId, setPendingId] = useState<string | null>(null)
  const [, startTransition] = useTransition()

  function handleUnblock(blockId: string) {
    if (!unblockAction) return
    setError(null)
    setPendingId(blockId)
    startTransition(async () => {
      const res = await unblockAction(blockId)
      setPendingId(null)
      if (!res.success) {
        setError(res.error)
        return
      }
      setItems((prev) => prev.filter((p) => p.blockId !== blockId))
      router.refresh()
    })
  }

  return (
    <section className="grid gap-2.5 border-b border-portal-inner-line pb-4">
      <div className="flex items-center gap-2">
        <UserMinusIcon className="size-5 text-portal-soft" aria-hidden />
        <h3 className="text-base font-semibold text-portal-ink">Personas bloqueadas</h3>
      </div>
      {error ? (
        <p role="alert" className="rv-err">
          {error}
        </p>
      ) : null}
      {items.length === 0 ? (
        <p className="rv-small">No bloqueaste a nadie.</p>
      ) : (
        <ul className="grid gap-2">
          {items.map((person) => (
            <li
              key={person.blockId}
              className="flex items-center justify-between gap-3 rounded-2xl border border-portal-inner-line bg-portal-inner px-3.5 py-2.5"
            >
              <span className="truncate font-semibold text-portal-ink">{person.nickname}</span>
              <Button
                type="button"
                variant="pill-link"
                size="pill-sm"
                disabled={pendingId === person.blockId}
                onClick={() => handleUnblock(person.blockId)}
              >
                {pendingId === person.blockId ? 'Quitando…' : 'Desbloquear'}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

export type UnifiedPerfilViewProps = {
  profile: ProfileValues
  email: string
  avatarUrl: string | null
  favorites: FavoriteRow[]
  /** Contador único honesto (reservas completadas ∪ partidos RIVAL, deduplicado por booking_id). */
  activity: { played: number; venues: number; streakWeeks: number }
  rivalEnabled: boolean
  /** `null` si nunca eligió apodo en RIVAL todavía. */
  rivalCard?: RivalCardSummary | null
  blocked?: BlockedPerson[]
  updateProfileAction: (
    prevState: UpdateProfileResult,
    formData: FormData,
  ) => Promise<UpdateProfileResult>
  signOutAction: () => Promise<void>
  rivalPhoto?: RivalPhotoProps
  rivalAlerts?: RivalAlertsProps
  unblockAction?: UnblockPersonAction
}

/**
 * `/perfil`: cuenta unificada del jugador en vidrio Nocturna (IA-RIVAL.md §3.4).
 * Una sola identidad, una sola foto, un solo contador honesto, Tu Carta integrada y
 * Personas bloqueadas dentro de Privacidad y cuenta. Sin Próxima reserva, sin Álbum y sin Mi Club.
 */
export function UnifiedPerfilView({
  profile,
  email,
  avatarUrl,
  favorites,
  activity,
  rivalEnabled,
  rivalCard = null,
  blocked = [],
  updateProfileAction,
  signOutAction,
  rivalPhoto,
  rivalAlerts,
  unblockAction,
}: UnifiedPerfilViewProps) {
  const fullName = `${profile.firstName} ${profile.lastName}`.trim()
  const displayTitle = rivalCard?.nickname || fullName
  const photoUrl = rivalPhoto?.url ?? avatarUrl
  const [panel, setPanel] = useState<Panel | null>(null)
  const [shareOpen, setShareOpen] = useState(false)
  const trigger = useRef<HTMLElement | null>(null)
  const alertsEnabled = Boolean(rivalAlerts)

  useEffect(() => {
    function syncHash() {
      const hash = window.location.hash.slice(1)
      if (!hash) return
      if (hash === 'favoritos') {
        document.getElementById('favoritos')?.scrollIntoView({ behavior: 'smooth' })
        return
      }
      const next = hashToPanel(hash)
      if (next === 'avisos' && !alertsEnabled) return
      if (next) setPanel(next)
    }
    syncHash()
    window.addEventListener('hashchange', syncHash)
    return () => window.removeEventListener('hashchange', syncHash)
  }, [alertsEnabled])

  function clearHash() {
    if (window.location.hash) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search)
    }
  }

  function openPanel(key: Panel) {
    trigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setPanel(key)
  }

  const statItems = [
    { label: 'Partidos jugados', value: String(activity.played) },
    { label: 'Complejos', value: String(activity.venues) },
    {
      label: activity.streakWeeks === 1 ? 'Semana seguida' : 'Semanas seguidas',
      value: String(activity.streakWeeks),
    },
  ]

  return (
    <div className="portal-ambient min-h-[88vh]">
      <div className="pa-col grid gap-4">
        <h1 className="sr-only">Perfil</h1>

        {/* Bloque 1: Encabezado del jugador (foto única + identidad) */}
        <header className="pf-hero glass-painted rv-rise" style={rise(0)}>
          <button
            type="button"
            className="pf-avatar-btn"
            aria-label="Cambiar foto o editar mis datos"
            onClick={() => openPanel('editar')}
          >
            {photoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- foto de perfil ya optimizada
              <img src={photoUrl} alt="" className="pf-avatar-img" />
            ) : (
              <svg
                viewBox="0 0 72 72"
                className="pf-avatar-img"
                aria-hidden="true"
                focusable="false"
              >
                <rect width="72" height="72" rx="36" fill="var(--portal-inner)" />
                <text
                  x="36"
                  y="38"
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill="var(--portal-ink)"
                  fontSize="24"
                  fontWeight="700"
                >
                  {initials(profile.firstName, profile.lastName)}
                </text>
              </svg>
            )}
            <span className="pf-avatar-cam" aria-hidden>
              <CameraIcon className="size-3.5" />
            </span>
          </button>

          <div className="min-w-0">
            <p className="pa-me__name">{displayTitle}</p>
            {rivalCard?.nickname && fullName && fullName !== rivalCard.nickname ? (
              <p className="mt-0.5 truncate text-sm text-portal-muted">{fullName}</p>
            ) : null}
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-portal-soft">
              {rivalCard?.position ? (
                <span className="pa-tag">{POSITION_LABEL[rivalCard.position]}</span>
              ) : null}
              {profile.preferredArea ? (
                <span className="inline-flex items-center gap-1 text-sm text-portal-soft">
                  <MapPinIcon className="size-4 shrink-0" aria-hidden />
                  {profile.preferredArea}
                </span>
              ) : null}
            </div>
          </div>

          <button
            type="button"
            aria-label="Editar mis datos"
            onClick={() => openPanel('editar')}
            className="glass-painted inline-grid size-11 place-items-center rounded-full text-portal-ink focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-portal-green"
          >
            <PencilSimpleIcon className="size-5" aria-hidden />
          </button>
        </header>

        {/* Bloque 2: Actividad única deduplicada + Tu Carta compacta */}
        <section id="actividad" aria-label="Tu actividad" className="rv-rise" style={rise(1)}>
          <dl className="pa-stats pf-stats">
            {statItems.map((s) => (
              <div key={s.label} className="pa-stat glass-painted">
                <dt>{s.label}</dt>
                <dd>{s.value}</dd>
              </div>
            ))}
          </dl>
        </section>

        {rivalEnabled ? (
          <section
            aria-label="Tu Carta RIVAL"
            className="pf-carta glass-painted rv-rise"
            style={rise(2)}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <IdentificationCardIcon className="size-5 text-portal-slot-ink" aria-hidden />
                  <h2 className="text-lg font-bold text-portal-ink">Tu Carta</h2>
                </div>
                <p className="mt-1 text-sm text-portal-muted">
                  {rivalCard
                    ? `${rivalCard.nickname}${rivalCard.position ? ` · ${POSITION_LABEL[rivalCard.position]}` : ''} · ${activity.played} ${activity.played === 1 ? 'partido jugado' : 'partidos jugados'}`
                    : 'Elegí tu apodo para armar tu Carta y compartirla en redes.'}
                </p>
              </div>
            </div>
            {rivalCard ? (
              <Button
                type="button"
                variant="pill"
                size="pill"
                className="w-full"
                onClick={() => setShareOpen(true)}
              >
                Ver y compartir mi Carta
              </Button>
            ) : (
              <Button
                type="button"
                variant="pill-glass"
                size="pill"
                className="w-full backdrop-filter-none"
                onClick={() => openPanel('editar')}
              >
                Elegir apodo y activar mi Carta
              </Button>
            )}
          </section>
        ) : null}

        {/* Bloque 3a: Complejos guardados */}
        <section
          id="favoritos"
          aria-labelledby="perfil-favoritos-titulo"
          className="scroll-mt-20 grid gap-2.5 rv-rise"
          style={rise(3)}
        >
          <h2 id="perfil-favoritos-titulo" className="text-sm font-semibold text-portal-soft">
            Complejos guardados
          </h2>
          <div className="glass-painted rounded-[28px] p-4">
            <FavoritesList favorites={favorites} />
          </div>
        </section>

        {/* Bloque 3b: Menú ordenado de cuenta y privacidad */}
        <section aria-label="Configuración y privacidad" className="rv-rise" style={rise(4)}>
          <div className="pf-menu glass-painted">
            <button type="button" className="pf-row" onClick={() => openPanel('editar')}>
              <UserIcon className="size-5 text-portal-soft" aria-hidden />
              <span>Editar mis datos</span>
              <CaretRightIcon className="ml-auto size-4 text-portal-soft" aria-hidden />
            </button>

            {rivalAlerts ? (
              <button type="button" className="pf-row" onClick={() => openPanel('avisos')}>
                <BellSimpleIcon className="size-5 text-portal-soft" aria-hidden />
                <span>Avisos de partidos</span>
                <CaretRightIcon className="ml-auto size-4 text-portal-soft" aria-hidden />
              </button>
            ) : null}

            <button type="button" className="pf-row" onClick={() => openPanel('tema')}>
              <CircleHalfIcon className="size-5 text-portal-soft" aria-hidden />
              <span>Apariencia</span>
              <CaretRightIcon className="ml-auto size-4 text-portal-soft" aria-hidden />
            </button>

            <button type="button" className="pf-row" onClick={() => openPanel('privacidad')}>
              <ShieldCheckIcon className="size-5 text-portal-soft" aria-hidden />
              <span>Privacidad y cuenta</span>
              <CaretRightIcon className="ml-auto size-4 text-portal-soft" aria-hidden />
            </button>

            <form action={signOutAction}>
              <button type="submit" className="pf-row">
                <SignOutIcon className="size-5 text-portal-soft" aria-hidden />
                <span>Salir</span>
              </button>
            </form>
          </div>
        </section>
      </div>

      {/* Sheet único de secciones */}
      <Sheet
        open={panel !== null}
        onOpenChange={(open) => {
          if (!open) {
            setPanel(null)
            clearHash()
          }
        }}
      >
        <GlassSheetContent
          title={panel ? PANEL_TITLE[panel] : ''}
          onCloseAutoFocus={(e) => {
            if (trigger.current) {
              e.preventDefault()
              trigger.current.focus()
              trigger.current = null
            }
          }}
        >
          <div className="rv-stack gap-4" data-portal-fields>
            {panel === 'editar' ? (
              <div className="rv-stack gap-4">
                {rivalPhoto ? (
                  <section
                    id="foto"
                    className="rv-stack gap-2 border-b border-portal-inner-line pb-4"
                  >
                    <PlayerPhotoField
                      url={rivalPhoto.url}
                      initials={initials(profile.firstName, profile.lastName)}
                      uploadAction={rivalPhoto.uploadAction}
                      removeAction={rivalPhoto.removeAction}
                    />
                    <p className="rv-small">
                      Tu foto única para tu perfil y tus partidos. Podés quitarla cuando quieras.
                    </p>
                  </section>
                ) : null}

                <section id="tus-datos" className="rv-stack gap-3">
                  <div>
                    <b className="break-all text-portal-ink">{email}</b>
                    <p className="rv-small">El email no se puede cambiar.</p>
                  </div>
                  <ProfileForm
                    defaultValues={profile}
                    rivalDefaults={
                      rivalEnabled
                        ? {
                            nickname: rivalCard?.nickname ?? '',
                            position: rivalCard?.position ?? null,
                          }
                        : undefined
                    }
                    action={updateProfileAction}
                  />
                </section>
              </div>
            ) : null}

            {panel === 'avisos' && rivalAlerts ? (
              <RivalAlertsList
                alerts={rivalAlerts.alerts}
                unsubscribeAction={rivalAlerts.unsubscribeAction}
              />
            ) : null}

            {panel === 'tema' ? <ThemeToggle variant="glass" /> : null}

            {panel === 'privacidad' ? (
              <div id="privacidad" className="rv-stack gap-4">
                {rivalEnabled ? (
                  <BlockedList initialBlocked={blocked} unblockAction={unblockAction} />
                ) : null}

                {rivalEnabled ? (
                  <div className="border-b border-portal-inner-line pb-4">
                    <Link
                      href="/rival/reglas"
                      className={cn(
                        buttonVariants({ variant: 'pill-link', size: 'pill-sm' }),
                        'min-h-11 px-4',
                      )}
                    >
                      <ScrollIcon className="size-4" aria-hidden />
                      Reglas de RIVAL
                    </Link>
                  </div>
                ) : null}

                <section id="mis-datos" className="rv-stack gap-3">
                  <p className="rv-sub">
                    Bajá una copia de lo que guardamos de vos en TurnoGol: tu perfil, tus reservas y
                    tus pagos.
                  </p>
                  <DataExportButton />
                  <p className="rv-small">Es tu derecho de acceso, según la Ley 25.326.</p>
                </section>

                <section className="rv-stack gap-3 border-t border-portal-inner-line pt-4">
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
              </div>
            ) : null}
          </div>
        </GlassSheetContent>
      </Sheet>

      {rivalEnabled && rivalCard ? (
        <GlassShareCardSheet
          open={shareOpen}
          onOpenChange={setShareOpen}
          hasPhoto={Boolean(photoUrl)}
        />
      ) : null}
    </div>
  )
}
