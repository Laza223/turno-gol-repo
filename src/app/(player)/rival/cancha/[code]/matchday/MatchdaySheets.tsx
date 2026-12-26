'use client'

import { useRef, useState, useTransition } from 'react'
import { buildGroupShareHref } from '@/lib/booking/group-share'
import { initialOf } from '@/modules/rival/matchday-display'
import { RIVAL_OFFLINE_MESSAGE } from '@/modules/rival/rival-copy'
import { MessagePreview } from '../../../stadium/MessagePreview'
import { StadiumSheet } from '../../../stadium/StadiumSheet'

/**
 * "¡Partido armado!" (maqueta 3C) y "Pasar link": el mensaje para el grupo, sin precios, y el
 * botón de WhatsApp como link directo (nunca `window.open` después de un await: Safari lo bloquea).
 */
export function ShareSheet({
  open,
  onOpenChange,
  created,
  message,
  url,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Recién armado: el título festeja; si no, es el "Pasar link" de arriba. */
  created: boolean
  message: string
  url: string
}) {
  const [copied, setCopied] = useState(false)

  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }

  return (
    <StadiumSheet
      open={open}
      onOpenChange={(next) => {
        if (!next) setCopied(false)
        onOpenChange(next)
      }}
      title={created ? '¡Partido armado!' : 'Pasar el link'}
      description="Pasale el link al grupo. Confirman con un toque y el banco se arma solo."
    >
      <MessagePreview message={message} />
      <div className="rs-stack">
        <a
          className="rs-cta rs-cta--wa"
          href={buildGroupShareHref(message)}
          target="_blank"
          rel="noopener noreferrer"
        >
          Pasar al grupo por WhatsApp
        </a>
        <button type="button" className="rs-ghost" onClick={copy}>
          {copied ? 'Link copiado' : 'Copiar link'}
        </button>
        <p className="sr-only" role="status">
          {copied ? 'Link copiado' : ''}
        </p>
      </div>
    </StadiumSheet>
  )
}

/** "Te bajaste del partido" (maqueta 2C): quién subió del banco y el aviso al grupo en un toque. */
export function PromotedSheet({
  open,
  onOpenChange,
  promoted,
  quota,
  message,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  promoted: string[]
  /** "10/10". */
  quota: string
  message: string
}) {
  const who =
    promoted.length === 1
      ? `Subió ${promoted[0]} del banco`
      : `Subieron ${promoted.slice(0, -1).join(', ')} y ${promoted.at(-1)} del banco`
  return (
    <StadiumSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Te bajaste del partido"
      description="Sin problema. Tu lugar ya está cubierto."
    >
      <div className="rs-promoted">
        <span className="rs-chip" aria-hidden="true">
          {initialOf(promoted[0] ?? '')}
        </span>
        <div>
          <b>{who}</b>
          <span>
            {promoted.length === 1 ? 'Ya está en la cancha' : 'Ya están en la cancha'} · {quota}
          </span>
        </div>
      </div>
      <div className="rs-stack">
        <a
          className="rs-cta rs-cta--wa"
          href={buildGroupShareHref(message)}
          target="_blank"
          rel="noopener noreferrer"
        >
          Avisar al grupo por WhatsApp
        </a>
        <button type="button" className="rs-ghost" onClick={() => onOpenChange(false)}>
          Listo
        </button>
      </div>
    </StadiumSheet>
  )
}

/** Confirmación de "Cancelar partido": dice qué pasa con el turno, que no se toca. */
export function CancelSheet({
  open,
  onOpenChange,
  hasBooking,
  onConfirm,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Con turno reservado: aclara que la reserva del complejo sigue. */
  hasBooking: boolean
  onConfirm: () => Promise<{ error: string } | null>
}) {
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const backRef = useRef<HTMLButtonElement>(null)

  function confirm() {
    setError(null)
    startTransition(async () => {
      try {
        const res = await onConfirm()
        if (res) startTransition(() => setError(res.error))
      } catch {
        startTransition(() => setError(RIVAL_OFFLINE_MESSAGE))
      }
    })
  }

  return (
    <StadiumSheet
      open={open}
      onOpenChange={(next) => {
        if (!next) setError(null)
        onOpenChange(next)
      }}
      // El foco arranca en "Volver": un Enter apurado no cancela el partido.
      onOpenAutoFocus={(e) => {
        e.preventDefault()
        backRef.current?.focus()
      }}
      title="¿Cancelar el partido?"
      description={
        hasBooking
          ? 'Los anotados lo van a ver cancelado. Tu turno en el complejo sigue reservado. Si no lo van a usar, avisale al complejo.'
          : 'Los anotados lo van a ver cancelado. No se puede deshacer.'
      }
    >
      {error ? (
        <p role="alert" className="rs-error">
          {error}
        </p>
      ) : null}
      <div className="rs-stack">
        <button
          type="button"
          className="rs-ghost rs-ghost--danger"
          disabled={pending}
          aria-busy={pending}
          onClick={confirm}
        >
          {pending ? 'Cancelando…' : 'Sí, cancelar partido'}
        </button>
        <button
          ref={backRef}
          type="button"
          className="rs-ghost"
          onClick={() => onOpenChange(false)}
        >
          Volver
        </button>
      </div>
    </StadiumSheet>
  )
}

/** "Equipos guardados" (maqueta 2G): el mensaje con los dos equipos para el grupo, sin precios. */
export function TeamsSavedSheet({
  open,
  onOpenChange,
  message,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  message: string
}) {
  return (
    <StadiumSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Equipos guardados"
      description="Pasáselos al grupo así cada uno sabe con quién juega."
    >
      <MessagePreview message={message} />
      <div className="rs-stack">
        <a
          className="rs-cta rs-cta--wa"
          href={buildGroupShareHref(message)}
          target="_blank"
          rel="noopener noreferrer"
        >
          Pasar equipos por WhatsApp
        </a>
        <button type="button" className="rs-ghost" onClick={() => onOpenChange(false)}>
          Listo
        </button>
      </div>
    </StadiumSheet>
  )
}
