'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { TrashIcon } from '@phosphor-icons/react/ssr'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import type { ActionResult } from '@/shared/types/action-result'

type Props = {
  name: string
  action: () => Promise<ActionResult>
  /** A dónde ir después de descartar (la lista de borradores). */
  afterHref: string
}

export function DiscardDraftButton({ name, action, afterHref }: Props) {
  const router = useRouter()
  const [open, setOpen] = useState(false)

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        className="h-12 w-full text-destructive hover:text-destructive sm:w-auto"
        onClick={() => setOpen(true)}
      >
        <TrashIcon className="h-4 w-4" aria-hidden="true" />
        Descartar
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        variant="destructive"
        title={`¿Descartar ${name}?`}
        description="Se borra del todo, con las canchas y los datos que cargaste, y no se puede recuperar. Si después el dueño dice que sí, lo cargás de nuevo."
        confirmLabel="Descartar"
        onConfirm={async () => {
          const result = await action()
          if (result.success) router.push(afterHref)
          return result
        }}
      />
    </>
  )
}
