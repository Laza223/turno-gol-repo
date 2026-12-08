import { Fragment } from 'react'
import { Skeleton } from '@/components/ui/skeleton'

/**
 * Skeleton con la silueta REAL de la grilla (MASTER §5.3 "Espera").
 *
 * Desde el rediseño (pages/grilla.md §1) la vista NO tiene encabezado propio: el
 * segmento, la tira semanal y el chip viven en la barra superior del panel, que
 * ya está pintada cuando este skeleton aparece. Dibujarlos acá de nuevo —como
 * hacía la versión anterior, con título, fecha, densidad y las siete píldoras—
 * mostraba cuatro filas que la página real no tiene, así que la grilla saltaba
 * hacia arriba al terminar de cargar. La silueta es la matriz y nada más.
 *
 * En el celular y la tablet la fecha también vive en la barra de arriba
 * (rediseño mobile, 2026-12-07) y la matriz va de borde a borde, pegada a la
 * barra: igual que la real.
 */
export default function GrillaLoading() {
  return (
    <main className="max-w-full space-y-2">
      {/* Matriz: eje horario + columnas de canchas, con las medidas de §4. */}
      <div className="overflow-hidden rounded-xl border border-border bg-card max-lg:-mx-4 max-lg:-mt-4 max-lg:rounded-none max-lg:border-x-0 max-lg:border-t-0 sm:max-lg:-mx-6">
        <div
          className="grid gap-1 p-1 [--tg-col:0px] [--tg-hours:2.25rem] lg:[--tg-col:4.75rem] lg:[--tg-hours:3.5rem]"
          style={{ gridTemplateColumns: 'var(--tg-hours) repeat(3, minmax(var(--tg-col), 1fr))' }}
        >
          {/* Header de canchas */}
          <div />
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={`h${i}`} className="h-6 w-full lg:h-8" />
          ))}
          {/* Filas de slots: 4rem de alto, igual que rowHeightRem. */}
          {Array.from({ length: 8 }).map((_, r) => (
            <Fragment key={`r${r}`}>
              <Skeleton className="mt-1 h-3 w-6 justify-self-end lg:w-8" />
              {Array.from({ length: 3 }).map((_, c) => (
                <Skeleton key={`c${r}-${c}`} className="h-[3.75rem] w-full rounded-md" />
              ))}
            </Fragment>
          ))}
        </div>
      </div>
    </main>
  )
}
