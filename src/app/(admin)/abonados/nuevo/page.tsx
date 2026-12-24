import { redirect } from 'next/navigation'
import { requireOperatorStaff } from '@/modules/staff/guards'
import { withTenantContext } from '@/shared/db/client'
import { listCourts } from '@/modules/courts/court.service'
import { AdminTitleBar } from '@/components/layout/admin-title-bar'
import AbonadoForm from './AbonadoForm'
import { submitNewAbonado, previewAbonadoSlotsAction } from './actions'
import { searchAbonadoPlayersAction } from '../actions'

export default async function NuevoAbonadoPage() {
  const auth = await requireOperatorStaff({ allowReadOnly: true })
  if (!auth.ok) redirect(auth.reason === 'plan' ? '/reactivar' : '/login')
  const { tenant } = auth

  const courts = await withTenantContext(tenant.id, (tx) => listCourts(tenant.id, tx))
  const courtOptions = courts.map((c) => ({ id: c.id, name: c.name, pricing: c.pricing }))

  return (
    <div className="space-y-3 lg:space-y-6">
      {/* Encabezados (2026-12-06): "‹ Turnos fijos / Nuevo turno fijo" va en la barra, en el teléfono y
          en la compu; abajo queda solo la línea que explica qué se hace acá. */}
      <h1 className="sr-only">Nuevo turno fijo</h1>
      <AdminTitleBar
        title="Nuevo turno fijo"
        back={{ href: '/abonados', label: 'Turnos fijos' }}
        desk
      />
      <p className="text-sm text-muted-foreground">
        Elegí cancha, día, horario y los datos del cliente.
      </p>
      <AbonadoForm
        courts={courtOptions}
        submitAction={submitNewAbonado}
        previewAction={previewAbonadoSlotsAction}
        searchPlayersAction={searchAbonadoPlayersAction}
      />
    </div>
  )
}
