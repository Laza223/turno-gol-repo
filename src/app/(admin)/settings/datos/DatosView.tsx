'use client'

import { useState } from 'react'
import Link from 'next/link'
import { DownloadSimpleIcon } from '@phosphor-icons/react/ssr'
import { Button } from '@/components/ui/button'
import { ListCard, ListRow } from '@/components/ui/list-row'
import { toast } from '@/hooks/use-toast'
import { assembleCsvFile } from '@/modules/reports/data-export'
import type { DataExportResult } from './actions'

type Dataset = 'bookings' | 'abonados' | 'clients'

export type DatosViewProps = {
  /** Prefijo de los archivos: `<slug>-<AAAA-MM-DD>`. */
  fileStem: string
  exportBookingsAction: (cursor: string | null) => Promise<DataExportResult>
  exportAbonadosAction: () => Promise<DataExportResult>
  exportClientsAction: () => Promise<DataExportResult>
}

const ROWS: Array<{
  dataset: Dataset
  label: string
  effect: string
  /** Para "Bajando… 4.000 reservas". */
  unit: string
  file: string
}> = [
  {
    dataset: 'bookings',
    label: 'Reservas',
    effect: 'Todas, desde la primera, con el cliente, el precio y lo que se cobró.',
    unit: 'reservas',
    file: 'reservas',
  },
  {
    dataset: 'abonados',
    label: 'Turnos fijos',
    effect: 'Todos, también los pausados y los que se dieron de baja.',
    unit: 'turnos fijos',
    file: 'turnos-fijos',
  },
  {
    dataset: 'clients',
    label: 'Clientes',
    effect: 'Todas las personas de Clientes y Fijos, con teléfono, email y etiquetas.',
    unit: 'clientes',
    file: 'clientes',
  },
]

/**
 * `/settings/datos`: el dueño baja sus datos en CSV (feature #9). Cumple lo
 * que promete `/precios`: "tus datos son tuyos y los exportás cuando quieras".
 *
 * Las reservas llegan de a páginas (`nextCursor`) y se juntan acá: una sola
 * respuesta con el historial entero de un complejo grande no entra en una
 * función. Fijos y clientes llegan en una sola vuelta.
 */
export function DatosView({
  fileStem,
  exportBookingsAction,
  exportAbonadosAction,
  exportClientsAction,
}: DatosViewProps) {
  const [busy, setBusy] = useState<Dataset | null>(null)
  const [progress, setProgress] = useState(0)

  const fetchers: Record<Dataset, (cursor: string | null) => Promise<DataExportResult>> = {
    bookings: exportBookingsAction,
    abonados: () => exportAbonadosAction(),
    clients: () => exportClientsAction(),
  }

  const download = async (row: (typeof ROWS)[number]) => {
    if (busy) return
    setBusy(row.dataset)
    setProgress(0)
    try {
      let cursor: string | null = null
      let header = ''
      let total = 0
      const bodies: string[] = []
      do {
        const res: DataExportResult = await fetchers[row.dataset](cursor)
        if (!res.success) {
          toast({ title: 'No se pudo descargar', description: res.error, variant: 'destructive' })
          return
        }
        header = res.header
        bodies.push(res.body)
        total += res.rows
        setProgress(total)
        cursor = res.nextCursor
      } while (cursor)

      saveFile(assembleCsvFile(header, bodies), `${fileStem}-${row.file}.csv`)
    } catch {
      toast({
        title: 'No se pudo descargar',
        description: 'Se cortó internet. Probá de nuevo.',
        variant: 'destructive',
      })
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="space-y-3 lg:space-y-6">
      <ListCard
        title="Bajá todo lo que cargaste"
        toolbar={
          <p className="text-sm text-muted-foreground">
            Los archivos abren en Excel y en Google Sheets.
          </p>
        }
      >
        {ROWS.map((row) => {
          const running = busy === row.dataset
          return (
            <ListRow
              key={row.dataset}
              title={row.label}
              subtitle={<span className="block whitespace-normal">{row.effect}</span>}
              actions={
                <Button
                  variant="outline"
                  onClick={() => download(row)}
                  isLoading={running}
                  disabled={busy !== null && !running}
                  className="w-full gap-1.5 lg:w-auto"
                >
                  {!running && <DownloadSimpleIcon className="h-4 w-4" aria-hidden="true" />}
                  {running
                    ? progress > 0
                      ? `Descargando... ${progress.toLocaleString('es-AR')} ${row.unit}`
                      : 'Descargando...'
                    : `Descargar ${row.label.toLowerCase()}`}
                </Button>
              }
            />
          )
        })}
      </ListCard>

      <div className="space-y-2 px-1 text-sm text-muted-foreground">
        <p>
          Los movimientos de caja se bajan desde{' '}
          <Link href="/analiticas" className="font-medium text-foreground underline">
            Reportes
          </Link>
          , mes por mes.
        </p>
        <p>Tienen datos de tus clientes: guardalos en un lugar seguro y no los compartas.</p>
      </div>
    </div>
  )
}

function saveFile(content: string, filename: string) {
  const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.style.display = 'none'
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  URL.revokeObjectURL(url)
  document.body.removeChild(a)
}
