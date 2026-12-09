import { Skeleton } from '@/components/ui/skeleton'

export default function Loading() {
  return (
    <div className="space-y-3 lg:space-y-6" aria-busy="true">
      {/* Sin encabezado en el cuerpo: título, pestañas y "Nuevo turno fijo" van en la barra
          (encabezados, 2026-12-06). */}
      {/* Píldoras de filtro */}
      <div className="flex gap-2 flex-wrap">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-8 w-20 rounded-full" />
        ))}
      </div>

      {/* Tabla: header + filas */}
      <div className="rounded-lg border bg-card divide-y divide-border">
        <div className="flex items-center gap-4 p-3">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-3 w-24 flex-1" />
          <Skeleton className="h-3 w-16" />
          <Skeleton className="h-3 w-16" />
          <Skeleton className="h-3 w-14" />
          <Skeleton className="h-3 w-20" />
        </div>
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="flex items-center gap-4 p-3">
            <Skeleton className="h-5 w-28" />
            <Skeleton className="h-5 w-36 flex-1" />
            <Skeleton className="h-5 w-20" />
            <Skeleton className="h-5 w-20" />
            <Skeleton className="h-6 w-16 rounded-full" />
            <Skeleton className="h-5 w-24" />
          </div>
        ))}
      </div>
    </div>
  )
}
