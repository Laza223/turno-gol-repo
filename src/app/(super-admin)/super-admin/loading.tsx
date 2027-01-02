import { Skeleton } from '@/components/ui/skeleton'

/**
 * Fallback de carga para `/super-admin/*`. Usa `<Skeleton />` y tokens de tema
 * (`bg-card`, `border-border`) para evitar flashes blancos al navegar.
 */
export default function SuperAdminLoading() {
  return (
    <div className="space-y-3 lg:space-y-6" aria-busy="true" role="status" aria-label="Cargando…">
      <div className="space-y-2">
        <Skeleton aria-hidden className="h-8 w-48 rounded-lg" />
        <Skeleton aria-hidden className="h-4 w-72 max-w-full rounded-md" />
      </div>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton aria-hidden key={i} className="h-28 rounded-xl border border-border bg-card" />
        ))}
      </div>
      <Skeleton aria-hidden className="h-72 w-full rounded-xl border border-border bg-card" />
    </div>
  )
}
