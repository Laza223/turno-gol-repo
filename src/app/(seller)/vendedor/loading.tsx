import { Skeleton } from '@/components/ui/skeleton'

/**
 * Fallback de carga para `/vendedor/*`. Usa `<Skeleton />` y tokens de tema
 * (`bg-card`, `border-border`) para evitar flashes blancos al navegar.
 */
export default function SellerLoading() {
  return (
    <div className="space-y-4" aria-busy="true" role="status" aria-label="Cargando…">
      <div className="space-y-2">
        <Skeleton aria-hidden className="h-7 w-44 rounded-lg" />
        <Skeleton aria-hidden className="h-4 w-64 max-w-full rounded-md" />
      </div>
      <div className="space-y-3">
        {[0, 1, 2].map((i) => (
          <Skeleton
            aria-hidden
            key={i}
            className="h-24 w-full rounded-xl border border-border bg-card"
          />
        ))}
      </div>
    </div>
  )
}
