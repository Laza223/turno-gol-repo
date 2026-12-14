'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import type { ActionResult } from '@/shared/types/action-result'

/** Desactivar (con confirmación) o volver a activar a un vendedor. */
export function SellerStatusButton({
  name,
  active,
  action,
}: {
  name: string
  active: boolean
  action: () => Promise<ActionResult>
}) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button
        type="button"
        variant={active ? 'ghost' : 'outline'}
        size="sm"
        className="h-11 md:h-9"
        onClick={() => setOpen(true)}
      >
        {active ? 'Desactivar' : 'Activar'}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={active ? `¿Desactivar a ${name}?` : `¿Activar a ${name}?`}
        description={
          active
            ? 'No va a poder entrar a su panel ni cargar complejos. Sus borradores quedan como están.'
            : 'Vuelve a entrar a su panel con su mail y su contraseña.'
        }
        confirmLabel={active ? 'Desactivar' : 'Activar'}
        variant={active ? 'destructive' : 'default'}
        onConfirm={action}
      />
    </>
  )
}
