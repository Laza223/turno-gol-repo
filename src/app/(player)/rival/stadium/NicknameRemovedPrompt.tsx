'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import type { ChooseNewNicknameAction } from '../safety-actions'
import { NicknameSheet } from './NicknameSheet'

/**
 * TurnoGol sacó el apodo (maqueta 2H): se pide otro al entrar. Se puede cerrar; mientras tanto
 * figura como "Jugador". Guardar también acepta las reglas vigentes.
 */
export function NicknameRemovedPrompt({
  chooseAction,
  onClose,
}: {
  chooseAction: ChooseNewNicknameAction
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
      title="Elegí otro apodo"
      description="Sacamos el que tenías porque no cumplía las reglas de RIVAL."
      defaultNickname=""
      submitLabel="Guardar"
      onSubmit={async (value) => {
        const res = await chooseAction(value)
        if (!res.success) return { error: res.error }
        close()
        router.refresh()
        return null
      }}
    />
  )
}
