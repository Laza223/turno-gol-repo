'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import type { SupportActionResult } from '../actions'

export type UpdateMarketplaceVisibilityAction = (
  tenantId: string,
  visible: boolean,
) => Promise<SupportActionResult>

type Props = {
  tenantId: string
  initialVisible: boolean
  action: UpdateMarketplaceVisibilityAction
}

/**
 * "Ocultar del buscador" / "Volver a mostrar": saca un complejo (por ejemplo, uno de muestra) de la
 * búsqueda, las localidades, el sitemap y RIVAL. La ficha sigue abriendo por link, con noindex.
 */
export function MarketplaceVisibilityToggle({ tenantId, initialVisible, action }: Props) {
  const router = useRouter()
  const [visible, setVisible] = useState(initialVisible)
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)

  const handleToggle = () => {
    if (isPending) return
    const nextVisible = !visible
    setVisible(nextVisible)
    setError(null)

    startTransition(async () => {
      const res = await action(tenantId, nextVisible)
      if (res.success) {
        router.refresh()
      } else {
        // Después del await, un set* suelto ya no es parte de la transición: se pintaba un
        // render antes de que `pending` bajara, con los controles todavía deshabilitados.
        startTransition(() => {
          setVisible(visible)
          setError(res.error)
        })
      }
    })
  }

  return (
    <div className="flex flex-col items-start gap-1.5">
      <span className="text-sm font-medium text-foreground">
        {visible ? 'Visible' : 'Oculto: solo se abre con el link'}
      </span>
      <Button type="button" variant="outline" size="sm" disabled={isPending} onClick={handleToggle}>
        {isPending ? 'Guardando…' : visible ? 'Ocultar del buscador' : 'Volver a mostrar'}
      </Button>
      {error && (
        <p role="alert" className="text-xs text-red-700 dark:text-red-400">
          {error}
        </p>
      )}
    </div>
  )
}
