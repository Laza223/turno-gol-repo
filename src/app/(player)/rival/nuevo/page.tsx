import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { extractAuthUser } from '@/modules/auth/auth.middleware'
import { requireAcceptedTerms } from '@/modules/players/terms-gate'
import { buildMetadata } from '@/lib/seo/metadata'
import { listMyFijos } from '@/modules/rival/matchday.service'
import {
  canCreateAnyMatchday,
  isMatchdayEnabled,
  isRivalEnabled,
} from '@/modules/rival/rival.flags'
import {
  getBoardPublishPrefill,
  getRepeatPrefill,
  getRivalWelcomeState,
  listEligibleTenants,
  listUpcomingConfirmedBookings,
} from '@/modules/rival/rival.service'
import {
  intentFromNecesito,
  resolveRepeatPrefill,
  resolveReservaPrefill,
} from '@/modules/rival/rival-form'
import { welcomeNeeds } from '@/modules/rival/rival-join-rule'
import { artNowParts } from '@/shared/dates/art'
import { acceptRivalWelcomeAction, createMatchAction } from '../actions'
import { NewMatchForm } from './NewMatchForm'
import { RIVAL_GHOST } from '../rival-classes'
import { RivalScreen } from '../RivalScreen'
import { WelcomeCard } from '../WelcomeCard'
import { loadWelcomePhoto } from '../welcome-photo'

export function generateMetadata(): Metadata {
  return buildMetadata({
    title: 'Armar un partido · RIVAL',
    description: 'Armá tu partido: decí qué necesitás y publicalo en RIVAL.',
    path: '/rival/nuevo',
    noIndex: true,
  })
}

/** A dónde vuelve el login: conserva la reserva, el partido a repetir o la intención ya elegida. */
function loginBackPath(q: { reserva?: string; desde?: string; necesito?: string }): string {
  const entry = (['reserva', 'desde', 'necesito'] as const).find((k) => q[k])
  const value = entry ? q[entry] : undefined
  return entry && value ? `/rival/nuevo?${entry}=${encodeURIComponent(value)}` : '/rival/nuevo'
}

export default async function NuevoPartidoPage(props: {
  searchParams: Promise<{ reserva?: string; desde?: string; necesito?: string }>
}) {
  if (!(await isRivalEnabled())) notFound()
  const [{ reserva, desde, necesito }, user] = await Promise.all([
    props.searchParams,
    extractAuthUser(),
  ])
  if (!user || user.type !== 'player') {
    // El `next` conserva la precarga: volver del login cae en la misma pantalla.
    redirect(`/ingresar?next=${encodeURIComponent(loginBackPath({ reserva, desde, necesito }))}`)
  }
  await requireAcceptedTerms(user.playerId, loginBackPath({ reserva, desde, necesito }))

  // RIVAL Fase 1: quien está en la lista va a la pantalla nueva (con `desde` o `necesito`, repetir o
  // buscar rival de v1, se queda acá). El miembro de un Fijo fuera de la lista sigue armando v1 y
  // ve un link a la fecha de su Fijo.
  const matchday = await matchdayAccess(user.playerId, user.email)
  if (matchday === 'any' && !desde && !necesito) {
    redirect(reserva ? `/rival/armar?reserva=${encodeURIComponent(reserva)}` : '/rival/armar')
  }

  const welcome = await getRivalWelcomeState(user.playerId)
  if (!welcome) notFound()
  // Para armar alcanzan el nombre y las reglas: la posición y la zona se piden al sumarse.
  const needs = welcomeNeeds(welcome, 'armar')

  return (
    <RivalScreen>
      <header className="rv-rise grid gap-1.5">
        <p className="pa-eyebrow max-md:hidden">RIVAL powered by TurnoGol</p>
        <h1 className="rv-h1">Armá tu partido</h1>
        {matchday === 'fijo' ? (
          <Link href="/rival/armar" className={RIVAL_GHOST}>
            Armar la fecha de tu Fijo
          </Link>
        ) : null}
      </header>
      {needs ? (
        <WelcomeCard
          needs={needs}
          defaultName={welcome.firstName}
          defaultPosition={welcome.position}
          defaultZone={welcome.zone}
          action={acceptRivalWelcomeAction}
          // El título y esta bajada solo valen con las reglas ya aceptadas (falta el apellido).
          title="Un dato más para armar tu partido"
          intro={
            needs.identity
              ? undefined
              : 'Así los demás saben quién arma el partido. Te lo pedimos una sola vez.'
          }
          photo={needs.identity ? await loadWelcomePhoto(user.playerId) : undefined}
          dismissHref="/rival"
        />
      ) : (
        <NewMatchSection
          playerId={user.playerId}
          reserva={reserva}
          desde={desde}
          necesito={necesito}
        />
      )}
    </RivalScreen>
  )
}

/**
 * Qué puede armar en RIVAL Fase 1: `any` si está en la lista, `fijo` si solo es miembro de un Fijo,
 * `null` si nada (o la lista está vacía).
 */
async function matchdayAccess(
  playerId: string,
  email: string | null,
): Promise<'any' | 'fijo' | null> {
  if (!(await isMatchdayEnabled())) return null
  if (canCreateAnyMatchday(email)) return 'any'
  return (await listMyFijos(playerId)).length > 0 ? 'fijo' : null
}

async function NewMatchSection({
  playerId,
  reserva,
  desde,
  necesito,
}: {
  playerId: string
  reserva?: string
  desde?: string
  necesito?: string
}) {
  const [tenants, bookings, source, whatsapp] = await Promise.all([
    listEligibleTenants(),
    listUpcomingConfirmedBookings(playerId),
    // `?desde=` solo precarga un partido PROPIO (el service devuelve null si no lo es).
    desde ? getRepeatPrefill(playerId, desde) : null,
    getBoardPublishPrefill(playerId),
  ])
  const now = artNowParts()
  // La reserva se resuelve contra las del JUGADOR de la sesión: un id ajeno se ignora sin error.
  const prefill = resolveReservaPrefill(
    reserva,
    bookings,
    tenants.map((t) => t.id),
  )
  // La reserva (bloqueada) manda sobre la repetición (libre).
  const repeat = prefill
    ? null
    : resolveRepeatPrefill(
        source,
        tenants.map((t) => t.id),
        now.date,
      )
  return (
    <NewMatchForm
      tenants={tenants.map(({ openingHours, closedDates, closesNextDay, ...t }) => ({
        ...t,
        schedule: { openingHours, closedDates, closesNextDay },
      }))}
      bookings={bookings.map((b) => ({ tenantId: b.tenantId, startsAt: b.startsAt.toISOString() }))}
      prefill={prefill}
      repeat={repeat}
      today={now.date}
      nowTime={now.time}
      action={createMatchAction}
      initialIntent={intentFromNecesito(necesito)}
      whatsappPrefill={whatsapp.whatsapp}
    />
  )
}
