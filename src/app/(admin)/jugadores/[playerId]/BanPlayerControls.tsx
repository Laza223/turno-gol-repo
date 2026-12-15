'use client'

import type { ActionResult } from '@/shared/types/action-result'
import { useState } from 'react'
import { LockOpenIcon, ProhibitIcon } from '@phosphor-icons/react/ssr'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { BanPlayerDialog, type BanPlayerFn } from '@/components/admin/BanPlayerDialog'
import { toast } from '@/hooks/use-toast'
import type { BanCheckResult } from '@/modules/bans/ban.service'

type LiftFn = (playerId: string) => Promise<ActionResult>

type Props = {
  playerId: string
  /** Para el texto de confirmación del bloqueo (§4.11: unificado con /deudas). */
  playerName?: string
  ban: BanCheckResult
  banPlayerAction: BanPlayerFn
  liftPlayerBanAction: LiftFn
}

/**
 * Ban manual de mostrador (docs/producto/cancelaciones-y-bans.md Flujo 5B, ENS-8): el encargado bloquea/
 * desbloquea a un jugador conflictivo. Las Server Actions llegan por PROP,
 * no por import (mismo motivo que BookingActions.tsx: '../actions' es
 * 'use server' y arrastra node:async_hooks, que rompe Storybook).
 * Un ban con `bannedGlobal` (players.status='banned') no se gestiona desde
 * acá — solo se muestra el indicador (JugadorProfileView).
 *
 * El formulario de bloqueo vive en `BanPlayerDialog` (compartido con
 * `/deudas/ManualBanDialog.tsx` — misma action, mismos defaults, 🔴 auditoría
 * 2026-08-01 §4.11).
 */
export function BanPlayerControls({
  playerId,
  playerName,
  ban,
  banPlayerAction,
  liftPlayerBanAction,
}: Props) {
  const [banOpen, setBanOpen] = useState(false)
  const [liftOpen, setLiftOpen] = useState(false)

  async function onConfirmLift(): Promise<ActionResult> {
    const res = await liftPlayerBanAction(playerId)
    if (res.success) toast({ title: 'Bloqueo levantado', variant: 'success' })
    return res
  }

  if (ban.banned && ban.bannedGlobal) return null

  if (ban.banned) {
    return (
      <>
        <Button type="button" variant="outline" onClick={() => setLiftOpen(true)}>
          <LockOpenIcon aria-hidden="true" />
          Levantar bloqueo
        </Button>
        <ConfirmDialog
          open={liftOpen}
          onOpenChange={setLiftOpen}
          title="Levantar bloqueo"
          description="El jugador va a poder volver a reservar online en tu complejo de inmediato."
          confirmLabel="Levantar bloqueo"
          cancelLabel="Volver"
          onConfirm={onConfirmLift}
        />
      </>
    )
  }

  return (
    <>
      {/* Peligroso: contorno rojo con ícono (rediseño de botones 2026-12-03). */}
      <Button type="button" variant="destructive" onClick={() => setBanOpen(true)}>
        <ProhibitIcon aria-hidden="true" />
        Bloquear jugador
      </Button>
      <BanPlayerDialog
        open={banOpen}
        onOpenChange={setBanOpen}
        playerId={playerId}
        playerName={playerName}
        banPlayerAction={banPlayerAction}
        onBanned={() => toast({ title: 'Jugador bloqueado', variant: 'success' })}
      />
    </>
  )
}
