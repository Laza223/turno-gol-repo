'use client'

import Link from 'next/link'
import { RIVAL_RULES_PATH } from '@/modules/rival/rival-terms'
import { unstable_rethrow } from 'next/navigation'
import { useId, useState, useTransition } from 'react'
import { RIVAL_OFFLINE_MESSAGE } from '@/modules/rival/rival-copy'
import { StadiumSheet } from './StadiumSheet'

const MAX = 18

/**
 * Primer ingreso a RIVAL Fase 1 (maqueta 2A): solo el apodo. Sin casillas: la frase debajo del
 * botón es la aceptación de las reglas (clickwrap, como la decisión 2026-10-21). Los 18 años ya se
 * declararon al crear la cuenta. `onSubmit` guarda el apodo y hace la acción pendiente (el "Voy" o
 * el armado) en el mismo toque.
 */
export function NicknameSheet({
  open,
  onOpenChange,
  defaultNickname,
  submitLabel,
  onSubmit,
  title = '¿Cómo te dicen en la cancha?',
  description = 'Así te ven los del partido.',
}: {
  title?: string
  description?: string
  open: boolean
  onOpenChange: (open: boolean) => void
  defaultNickname: string
  submitLabel: string
  onSubmit: (nickname: string) => Promise<{ error: string } | null>
}) {
  const inputId = useId()
  const [nickname, setNickname] = useState(() => defaultNickname.slice(0, MAX))
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function submit(e: React.FormEvent) {
    e.preventDefault()
    startTransition(async () => {
      try {
        const res = await onSubmit(nickname)
        if (res) startTransition(() => setError(res.error))
      } catch (err) {
        // Un redirect de la action (armar lleva a La cancha) viaja como excepción: no se traga.
        unstable_rethrow(err)
        startTransition(() => setError(RIVAL_OFFLINE_MESSAGE))
      }
    })
  }

  return (
    <StadiumSheet open={open} onOpenChange={onOpenChange} title={title} description={description}>
      <form onSubmit={submit} className="rs-stack" noValidate>
        <div className="rs-field">
          <div className="flex items-baseline justify-between">
            <label htmlFor={inputId}>Apodo</label>
            <span className="rs-label" aria-hidden="true">
              {nickname.length}/{MAX}
            </span>
          </div>
          <input
            id={inputId}
            className="rs-input"
            value={nickname}
            maxLength={MAX}
            autoComplete="nickname"
            onChange={(e) => setNickname(e.target.value)}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${inputId}-error` : undefined}
          />
          {error ? (
            <p id={`${inputId}-error`} role="alert" className="rs-error">
              {error}
            </p>
          ) : null}
        </div>
        <button type="submit" className="rs-cta" disabled={pending} aria-busy={pending}>
          {pending ? 'Guardando…' : submitLabel}
        </button>
        <p className="rs-legal">
          Al seguir aceptás las{' '}
          <Link href={RIVAL_RULES_PATH} target="_blank">
            reglas de RIVAL
          </Link>
          . Los del partido ven tu apodo y, si tu grupo comparte la tarjeta, puede salir ahí.
        </p>
      </form>
    </StadiumSheet>
  )
}
