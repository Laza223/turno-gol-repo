'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import type { AcceptCardAction } from '../matchday-actions'
import { NicknameSheet } from './NicknameSheet'

/**
 * Cambiaron las reglas de RIVAL desde que aceptó: se pide la versión vigente al entrar, con el
 * apodo ya puesto. Se puede cerrar y mirar; para sumar algo hay que aceptar.
 */
export function TermsPrompt({
  nickname,
  acceptAction,
  onClose,
}: {
  nickname: string
  acceptAction: AcceptCardAction
  /** Para quien la vuelve a abrir (Tu Carta): avisa que se cerró. */
  onClose?: () => void
}) {
  const router = useRouter()
  const [open, setOpen] = useState(true)
  const close = () => {
    setOpen(false)
    onClose?.()
  }
  return (
    <NicknameSheet
      open={open}
      onOpenChange={(o) => !o && close()}
      title="Cambiaron las reglas de RIVAL"
      description="Ahora podés bloquear y denunciar a otra persona. Y si te postulás a un aviso, quien maneja el partido ve también cuántos partidos jugaste en los últimos 12 meses. Todo está en las reglas."
      defaultNickname={nickname}
      submitLabel="Aceptar y seguir"
      onSubmit={async (value) => {
        const res = await acceptAction(value)
        if (!res.success) return { error: res.error }
        close()
        router.refresh()
        return null
      }}
    />
  )
}
