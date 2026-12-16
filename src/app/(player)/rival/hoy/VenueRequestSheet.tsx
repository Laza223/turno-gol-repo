'use client'

import { unstable_rethrow } from 'next/navigation'
import { useId, useState, useTransition } from 'react'
import type { VenueRequestInput } from '@/modules/rival/hoy.types'
import { RIVAL_OFFLINE_MESSAGE } from '@/modules/rival/rival-copy'
import type { RequestVenueAction } from '../hoy-actions'
import type { AcceptCardAction } from '../matchday-actions'
import { NicknameSheet } from '../stadium/NicknameSheet'
import { StadiumSheet } from '../stadium/StadiumSheet'

const FREQUENCIES = [
  { value: 'weekly', label: 'Todas las semanas' },
  { value: 'sometimes', label: 'De vez en cuando' },
] as const

const EMPTY: VenueRequestInput = { venueName: '', city: '', instagram: '', frequency: 'weekly' }

/**
 * "Pedí tu cancha" (maquetas 2J y 2K): complejo, localidad, Instagram del complejo y frecuencia.
 * Ningún contacto de una persona. Quien nunca entró a RIVAL elige antes el apodo (acepta las
 * reglas, que dicen qué se guarda) y el pedido sale en el mismo toque.
 */
export function VenueRequestSheet({
  nickname,
  onClose,
  requestAction,
  acceptCardAction,
}: {
  nickname: string
  onClose: () => void
  requestAction: RequestVenueAction
  acceptCardAction: AcceptCardAction
}) {
  const id = useId()
  const [form, setForm] = useState<VenueRequestInput>(EMPTY)
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState(false)
  const [needsCard, setNeedsCard] = useState(false)
  const [pending, startTransition] = useTransition()

  const set = (patch: Partial<VenueRequestInput>) => setForm((f) => ({ ...f, ...patch }))

  function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    startTransition(async () => {
      try {
        const res = await requestAction(form)
        startTransition(() => {
          if (res.success) setSent(true)
          else if ('code' in res && res.code === 'welcome_required') setNeedsCard(true)
          else setError(res.error)
        })
      } catch (err) {
        unstable_rethrow(err)
        startTransition(() => setError(RIVAL_OFFLINE_MESSAGE))
      }
    })
  }

  async function acceptAndSend(value: string): Promise<{ error: string } | null> {
    const card = await acceptCardAction(value)
    if (!card.success) return { error: card.error }
    const res = await requestAction(form)
    if (!res.success) return { error: res.error }
    setNeedsCard(false)
    setSent(true)
    return null
  }

  if (needsCard) {
    return (
      <NicknameSheet
        open
        onOpenChange={(o) => {
          if (!o) setNeedsCard(false)
        }}
        defaultNickname={nickname}
        submitLabel="Aceptar y enviar el pedido"
        onSubmit={acceptAndSend}
      />
    )
  }

  if (sent) {
    return (
      <StadiumSheet
        open
        onOpenChange={(o) => {
          if (!o) onClose()
        }}
        title="Pedido enviado"
        description={`Anotamos a ${form.venueName.trim()}. Mientras tanto, podés armar el partido en un complejo que ya esté en TurnoGol.`}
      >
        <div className="rs-stack">
          <button type="button" className="rs-cta" onClick={onClose}>
            Listo
          </button>
        </div>
      </StadiumSheet>
    )
  }

  return (
    <StadiumSheet
      open
      onOpenChange={(o) => {
        if (!o) onClose()
      }}
      title="Pedí tu cancha"
      description="Decinos dónde juegan. Con los pedidos elegimos a qué complejos escribirles primero."
    >
      <form onSubmit={submit} className="rs-stack" noValidate>
        <div className="rs-field">
          <label htmlFor={`${id}-venue`}>Complejo</label>
          <input
            id={`${id}-venue`}
            className="rs-input"
            value={form.venueName}
            maxLength={60}
            autoComplete="off"
            onChange={(e) => set({ venueName: e.target.value })}
          />
        </div>
        <div className="rs-field">
          <label htmlFor={`${id}-city`}>Localidad</label>
          <input
            id={`${id}-city`}
            className="rs-input"
            value={form.city}
            maxLength={60}
            autoComplete="off"
            onChange={(e) => set({ city: e.target.value })}
          />
        </div>
        <div className="rs-field">
          <label htmlFor={`${id}-ig`}>Instagram del complejo, si lo sabés</label>
          <input
            id={`${id}-ig`}
            className="rs-input"
            value={form.instagram}
            maxLength={31}
            placeholder="@"
            autoCapitalize="none"
            autoComplete="off"
            onChange={(e) => set({ instagram: e.target.value })}
          />
        </div>
        <fieldset>
          <legend className="rs-label">¿Cada cuánto juegan ahí?</legend>
          <div className="rs-chips">
            {FREQUENCIES.map((f) => (
              <button
                key={f.value}
                type="button"
                className="rs-pill"
                aria-pressed={form.frequency === f.value}
                onClick={() => set({ frequency: f.value })}
              >
                {f.label}
              </button>
            ))}
          </div>
        </fieldset>
        {error ? (
          <p role="alert" className="rs-error">
            {error}
          </p>
        ) : null}
        <button type="submit" className="rs-cta" disabled={pending} aria-busy={pending}>
          {pending ? 'Enviando…' : 'Enviar pedido'}
        </button>
      </form>
    </StadiumSheet>
  )
}
