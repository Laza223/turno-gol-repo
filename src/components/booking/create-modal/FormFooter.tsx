'use client'

import type { ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { DialogFooter } from '@/components/ui/dialog'
import { Notice } from '@/components/ui/notice'

/**
 * El pie de la Nueva reserva: "Cancelar" y un solo botón que dice lo que pasa ("Agendar turno",
 * "Agendar y cobrar $ 40.000"). Verde para agendar; oscuro (`neutral`) para bloquear, que nunca
 * mueve plata. Reemplaza al "Resumen" de la derecha: la cancha y la hora ya están en el título y
 * la plata en el botón.
 */
export function FormFooter({
  label,
  icon,
  tone = 'primary',
  onCancel,
  isPending,
  disabled = false,
  error,
}: {
  label: string
  icon: ReactNode
  tone?: 'primary' | 'neutral'
  onCancel: () => void
  isPending: boolean
  disabled?: boolean
  error?: string | null
}) {
  return (
    <DialogFooter>
      {error && <Notice tone="error">{error}</Notice>}
      <div className="flex items-center gap-2">
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancelar
        </Button>
        <Button
          type="submit"
          variant={tone === 'neutral' ? 'neutral' : 'default'}
          isLoading={isPending}
          disabled={disabled}
          className="min-w-0 flex-1"
        >
          {isPending ? null : icon}
          {label}
        </Button>
      </div>
    </DialogFooter>
  )
}
