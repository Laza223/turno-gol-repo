import type { ReactNode } from 'react'
import Link from 'next/link'
import { WhatsappLogoIcon } from '@phosphor-icons/react/ssr'
import { buttonVariants } from '@/components/ui/button'
import { callHeadline, joinerMessage, joinLabel } from '@/modules/match-calls/match-call-display'
import type { PublicMatchCall } from '@/modules/match-calls/match-call.types'
import type { ActionResult } from '@/shared/types/action-result'
import { MatchCallForm } from './MatchCallForm'
import { MatchCallPlace, MatchCallShell } from './MatchCallShell'

export type MatchCallContact = { whatsappUrl: string | null; toTenant: boolean }

const pill = (variant: 'pill' | 'pill-link') =>
  buttonVariants({ variant, size: 'pill', className: 'w-full' })

/**
 * La página del link de un aviso "Se busca" que publicó el complejo (migr. 150). Sin personas ni
 * números: el WhatsApp aparece recién cuando quien mira se anotó.
 */
export function MatchCallView({
  call,
  now,
  gate,
  contact,
  joinAction,
  leaveAction,
}: {
  call: PublicMatchCall
  now: Date
  /** El botón que abre el ingreso, sin sesión de jugador. */
  gate: ReactNode
  /** A quién escribirle; `null` si no está anotado. */
  contact: MatchCallContact | null
  joinAction: () => Promise<ActionResult>
  leaveAction: () => Promise<ActionResult>
}) {
  const toComplex = (
    <Link href={`/${call.tenantSlug}`} className={pill('pill-link')}>
      Ver el complejo
    </Link>
  )

  if (!call.isOpen) {
    return (
      <MatchCallShell
        kicker="Se busca"
        title="Este aviso ya se cerró"
        backHref={`/${call.tenantSlug}`}
        publishedByComplex
      >
        <p className="rv-sub mb-6 text-center">
          Ya consiguieron, o el partido empezó, cambió de horario o se canceló. En la página de{' '}
          {call.tenantName} podés ver otros partidos y reservar tu cancha.
        </p>
        {toComplex}
      </MatchCallShell>
    )
  }

  if (contact) {
    return (
      <MatchCallShell
        kicker="Te anotaste"
        title={
          contact.toTenant
            ? 'Escribile al complejo para cerrar el partido'
            : 'Escribile para cerrar el partido'
        }
        startsAt={call.startsAt}
        backHref={`/${call.tenantSlug}`}
        publishedByComplex
      >
        <div className="sb-card glass-painted">
          <div>
            <b>{call.tenantName}</b>
            <p className="rv-small">
              {call.courtName} · Fútbol {call.format}
            </p>
          </div>
          {contact.whatsappUrl && (
            <>
              <hr />
              <div className="grid gap-1">
                <p className="rv-small">Tu mensaje</p>
                <p className="text-[15.5px] leading-snug">{joinerMessage(call, now)}</p>
              </div>
            </>
          )}
        </div>
        <div className="rv-stack">
          {contact.whatsappUrl ? (
            <a
              href={contact.whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={pill('pill')}
            >
              <WhatsappLogoIcon aria-hidden className="size-6" />
              Escribirle por WhatsApp
            </a>
          ) : (
            <>
              <p className="sb-note">
                El complejo todavía no cargó un WhatsApp. Buscá cómo contactarlo en su página.
              </p>
              {toComplex}
            </>
          )}
          <MatchCallForm
            action={leaveAction}
            label="Ya no puedo ir"
            pendingLabel="Guardando..."
            variant="pill-link"
          />
          <p className="sb-note">
            {contact.toTenant
              ? 'El contacto es directo con el complejo. El partido se confirma cuando te responde.'
              : 'El contacto es con quien pidió el aviso. El partido se confirma cuando te responde.'}
          </p>
        </div>
      </MatchCallShell>
    )
  }

  return (
    <MatchCallShell
      kicker="Se busca"
      title={callHeadline(call, now)}
      startsAt={call.startsAt}
      backHref={`/${call.tenantSlug}`}
      publishedByComplex
    >
      <MatchCallPlace call={call} />
      <div className="rv-stack">
        {call.viewer === 'own' ? (
          <p className="sb-note">
            Este turno es tuyo. Compartí el link para que se anote más gente.
          </p>
        ) : call.isFull && call.viewer !== 'left' ? (
          <>
            <p className="sb-note">Ya se anotaron 10. No entra nadie más en este aviso.</p>
            {toComplex}
          </>
        ) : (
          <>
            {gate ?? (
              <MatchCallForm
                action={joinAction}
                label={joinLabel(call)}
                pendingLabel="Anotándote..."
              />
            )}
            <p className="sb-note">
              {gate ? 'Entrás con tu cuenta y te pasan' : 'Te anotás y te pasan'} el WhatsApp del
              complejo o de quien pidió este aviso para coordinar.
            </p>
          </>
        )}
      </div>
    </MatchCallShell>
  )
}
