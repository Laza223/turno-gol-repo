'use client'

import type { ActionResult } from '@/shared/types/action-result'
import { useState } from 'react'
import { Unlink } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { toast } from '@/hooks/use-toast'
import { AbonadoStatusBadge } from '@/app/(admin)/abonados/status-visual'
import type { PlayerFixedSlotRow } from '../queries'

const DAY_NAMES = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']

export type UnlinkContactFn = (playerId: string) => Promise<ActionResult>

/**
 * Turnos fijos a nombre del jugador, con el inverso de la vinculación de B13.
 *
 * "Desvincular" existe porque la vinculación es manual: un click equivocado
 * sobre una sugerencia de teléfono no puede quedar grabado para siempre, y no
 * hay ninguna otra pantalla que permita cambiarle el titular a un fijo. La
 * persona no se pierde al desvincular — `contact_name` y `contact_phone` siguen
 * en el fijo, así que vuelve a la lista de Personas como "Sin cuenta".
 */
export function PlayerFixedSlotsCard({
  playerId,
  playerName,
  slots,
  unlinkContactAction,
}: {
  playerId: string
  playerName: string
  slots: PlayerFixedSlotRow[]
  unlinkContactAction: UnlinkContactFn
}) {
  const [open, setOpen] = useState(false)

  if (slots.length === 0) return null

  return (
    <section className="card-premium rounded-xl p-4 lg:p-6">
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-sm font-semibold text-foreground">Turnos fijos</h2>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setOpen(true)}
          className="shrink-0"
        >
          <Unlink aria-hidden="true" />
          Desvincular
        </Button>
      </div>

      <ul className="mt-4 divide-y divide-slate-100 text-sm">
        {slots.map((s) => (
          <li key={s.id} className="flex items-center justify-between gap-3 py-2.5">
            <div className="min-w-0">
              <p className="font-medium text-foreground">
                {DAY_NAMES[s.dayOfWeek] ?? '—'} {s.timeStart.slice(0, 5)}–{s.timeEnd.slice(0, 5)}
              </p>
              <p className="truncate text-xs text-muted-foreground">
                {s.courtName} · a nombre de {s.contactName}
              </p>
            </div>
            <AbonadoStatusBadge status={s.status} className="shrink-0" />
          </li>
        ))}
      </ul>

      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={`Desvincular a ${playerName}`}
        description={
          <>
            {slots.length === 1 ? 'El turno fijo vuelve' : 'Los turnos fijos vuelven'} a figurar
            solo con el nombre y el teléfono del contacto, sin cuenta asociada.
          </>
        }
        consequences={[
          'Las reservas de esos fijos dejan de contar en su historial.',
          'La persona sigue apareciendo en Personas, como "Sin cuenta".',
          'Se puede volver a vincular desde esa lista.',
        ]}
        confirmLabel="Desvincular"
        variant="destructive"
        // Tiene vuelta atrás (se vuelve a vincular): sí o no en rojo, sin deslizar, como pausar una cancha.
        confirmStyle="buttons"
        onConfirm={async () => {
          const res = await unlinkContactAction(playerId)
          if (res.success) toast({ title: 'Turnos fijos desvinculados', variant: 'success' })
          return res
        }}
      />
    </section>
  )
}
