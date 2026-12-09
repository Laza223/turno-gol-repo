'use client'

import { useState } from 'react'
import dynamic from 'next/dynamic'
import { PlusIcon } from '@phosphor-icons/react/ssr'
import { Button } from '@/components/ui/button'
import type { CreateCashFlowAction } from './RegisterMovementModal'

const RegisterMovementModal = dynamic(
  () => import('./RegisterMovementModal').then((m) => m.RegisterMovementModal),
  { ssr: false },
)

/**
 * Botón + RegisterMovementModal: el alta manual de un movimiento, que cuelga
 * del libro de Caja › Cuentas ("Registrar movimiento"). Antes eran dos
 * componentes casi idénticos (CajaActions/EmptyMovementAction) — con el cierre
 * de caja eliminado, CajaActions quedó reducido a exactamente esto.
 */
export function AddMovementButton({
  label,
  date,
  cutoffMins,
  createCashFlowAction,
}: {
  label: string
  date: string
  /** Día operativo (ver operating-day.ts): lo reenvía a RegisterMovementModal. */
  cutoffMins: number
  createCashFlowAction: CreateCashFlowAction
}) {
  const [open, setOpen] = useState(false)
  return (
    <>
      {/* Secundario en contorno con el + (rediseño de botones 2026-12-02, 3B): en el Vagón se usó
          0 veces en diez noches, así que está a mano pero no compite con los movimientos. */}
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>
        <PlusIcon aria-hidden />
        {label}
      </Button>
      <RegisterMovementModal
        open={open}
        onClose={() => setOpen(false)}
        date={date}
        cutoffMins={cutoffMins}
        createCashFlowAction={createCashFlowAction}
      />
    </>
  )
}
