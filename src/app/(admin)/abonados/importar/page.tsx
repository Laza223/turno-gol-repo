import { redirect } from 'next/navigation'
import { requireOperatorStaff } from '@/modules/staff/guards'
import { withTenantContext } from '@/shared/db/client'
import { listCourts } from '@/modules/courts/court.service'
import {
  IMPORT_TEMPLATE,
  MAX_IMPORT_ROWS,
  serializeTable,
} from '@/modules/abonados/abonado-import.parse'
import { AdminTitleBar } from '@/components/layout/admin-title-bar'
import { ImportarFijosForm } from './ImportarFijosForm'
import { importAbonadosAction, previewAbonadoImportAction } from './actions'

export default async function ImportarFijosPage() {
  const auth = await requireOperatorStaff({ allowReadOnly: true })
  if (!auth.ok) redirect(auth.reason === 'plan' ? '/reactivar' : '/login')
  const { tenant } = auth

  const courts = await withTenantContext(tenant.id, (tx) => listCourts(tenant.id, tx))
  // La plantilla se arma acá y viaja como texto: el parser no entra al bundle
  // del navegador.
  const [header, ...example] = IMPORT_TEMPLATE

  return (
    <div className="space-y-3 lg:space-y-6">
      {/* Encabezados (2026-12-06): "‹ Turnos fijos / Importar turnos fijos" va en la barra, en el teléfono y
          en la compu; abajo queda solo la línea que explica qué se hace acá. */}
      <h1 className="sr-only">Importar turnos fijos</h1>
      <AdminTitleBar
        title="Importar turnos fijos"
        back={{ href: '/abonados', label: 'Turnos fijos' }}
        desk
      />
      <p className="text-sm text-muted-foreground">
        Cargá de una vez los fijos que hoy tenés en una planilla.
      </p>
      <ImportarFijosForm
        courtNames={courts.map((c) => c.name)}
        courtPricing={Object.fromEntries(courts.map((c) => [c.id, c.pricing]))}
        templateTsv={serializeTable(header, example)}
        templateCsv={serializeTable(header, example, ';')}
        maxRows={MAX_IMPORT_ROWS}
        previewAction={previewAbonadoImportAction}
        importAction={importAbonadosAction}
      />
    </div>
  )
}
