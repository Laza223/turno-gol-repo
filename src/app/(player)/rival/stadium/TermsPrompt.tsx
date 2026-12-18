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
}: {
  nickname: string
  acceptAction: AcceptCardAction
}) {
  const router = useRouter()
  const [open, setOpen] = useState(true)
  return (
    <NicknameSheet
      open={open}
      onOpenChange={setOpen}
      title="Cambiaron las reglas de RIVAL"
      description="Sumamos los clubes. Los de tu plantel ven tu apodo, tu número y tu rol, y se juega en un solo club a la vez. Lo demás sigue igual. La tabla del Fijo la ven los del grupo y un pedido de cancha lo guardamos 12 meses."
      defaultNickname={nickname}
      submitLabel="Aceptar y seguir"
      onSubmit={async (value) => {
        const res = await acceptAction(value)
        if (!res.success) return { error: res.error }
        setOpen(false)
        router.refresh()
        return null
      }}
    />
  )
}
