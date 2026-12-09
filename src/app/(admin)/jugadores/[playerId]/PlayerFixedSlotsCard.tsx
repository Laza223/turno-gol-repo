'use client'

import type { ActionResult } from '@/shared/types/action-result'
import { useState } from 'react'
import { LinkBreakIcon } from '@phosphor-icons/react/ssr'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { toast } from '@/hooks/use-toast'
import { ListCard, ListRow } from '@/components/ui/list-row'
import { abonadoStatusVisual } from '@/app/(admin)/abonados/status-visual'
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
    <>
      <ListCard
        title="Turnos fijos"
        action={
          <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
            <LinkBreakIcon aria-hidden="true" />
            Desvincular
          </Button>
        }
      >
        {slots.map((s) => {
          const status = abonadoStatusVisual(s.status)
          return (
            <ListRow
              key={s.id}
              title={`${DAY_NAMES[s.dayOfWeek] ?? '—'} ${s.timeStart.slice(0, 5)}–${s.timeEnd.slice(0, 5)}`}
              subtitle={`${s.courtName} · a nombre de ${s.contactName}`}
              status={{ text: status.label, tone: status.tone }}
            />
          )
        })}
      </ListCard>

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
    </>
  )
}
