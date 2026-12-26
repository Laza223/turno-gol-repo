import { requireAdminStaff } from '@/modules/staff/guards'
import { AddClosedDateForm } from './AddClosedDateForm'
import { HorariosForm } from './HorariosForm'
import { RemoveClosedDateForm } from './RemoveClosedDateForm'
import type { LooseOpeningHours } from '@/lib/schedule/schedule-view'
import { addClosedDateAction, removeClosedDateAction, updateHorariosAction } from './actions'
import { SettingsHeader } from '../SettingsHeader'
import { artTodayStr } from '@/shared/dates/art'
import { DAY_KEYS } from '@/shared/time/week-days'
import { withTenantContext } from '@/shared/db/client'
import { listCourts } from '@/modules/courts/court.service'
import { buildUniformWeek } from '@/modules/onboarding/onboarding.service'
import type { TenantRow } from '@/modules/tenants/tenant.types'
import { FormSection } from '@/components/ui/form-field'

const BLANK_WEEK: LooseOpeningHours = Object.fromEntries(
  DAY_KEYS.map((day) => [day, { open: '', close: '' }]),
)

/**
 * El complejo que le armaron sin horario o sin precio: va puesto lo que él ya dijo y vacío lo que
 * no. Proponerle un horario sería publicar uno que no eligió: guarda sin mirar y abre a las 8.
 */
async function pendingSetup(tenant: TenantRow) {
  const { pending_setup, onboarding_draft_hours, onboarding_draft_prices } = tenant.settings
  if (!pending_setup?.length) return null
  const courts = await withTenantContext(tenant.id, (tx) => listCourts(tenant.id, tx))
  return {
    missingHours: !onboarding_draft_hours,
    hours: onboarding_draft_hours
      ? buildUniformWeek(onboarding_draft_hours.openHour, onboarding_draft_hours.closeHour)
          .openingHours
      : BLANK_WEEK,
    courts: courts
      .filter((c) => c.pricing.rules.length === 0)
      .map((c) => ({
        id: c.id,
        // Las canchas las armó otro: el dueño reconoce la suya por el tamaño.
        name: `${c.name}, de ${c.format}`,
        suggestedCents: onboarding_draft_prices?.[String(c.format)]?.dayPrice ?? null,
      })),
  }
}

export default async function HorariosPage() {
  const { tenant } = await requireAdminStaff({ allowReadOnly: true })

  const pending = await pendingSetup(tenant)
  const hours = pending?.hours ?? (tenant.openingHours as LooseOpeningHours)
  const closedDates = (tenant.closedDates ?? []) as unknown as string[]
  const minDate = artTodayStr()
  const upcoming = closedDates.filter((d) => d >= minDate).sort()

  return (
    <div className="space-y-3 lg:space-y-6">
      <SettingsHeader title="Horarios" />

      {/* Un bloque por tema, en una columna (formularios, 2026-12-04). */}
      <div className="space-y-3">
        <HorariosForm hours={hours} pending={pending ?? undefined} action={updateHorariosAction} />

        {/* Un día cerrado solo saca los turnos de la reserva por internet: no
            cancela lo cargado y la carga manual sigue abierta
            (booking.service.ts, `closedDates` → `closedDay`). Va después del botón de horarios
            porque se guarda solo, con su "Agregar". */}
        <FormSection
          title="Días cerrados"
          description="Un feriado o un arreglo: ese día nadie reserva por internet. Los turnos ya cargados no se cancelan."
        >
          {upcoming.length > 0 ? (
            <ul className="flex flex-wrap gap-2">
              {upcoming.map((date) => (
                <li
                  key={date}
                  className="flex items-center gap-2 rounded-full border border-border py-1 pr-1 pl-3 text-sm text-foreground"
                >
                  <span>
                    {new Date(date + 'T12:00:00').toLocaleDateString('es-AR', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </span>
                  <RemoveClosedDateForm
                    date={date}
                    action={removeClosedDateAction}
                    addAction={addClosedDateAction}
                  />
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">
              No hay días cerrados. Agregá una fecha abajo para cerrar el complejo un día completo.
            </p>
          )}

          <AddClosedDateForm minDate={minDate} action={addClosedDateAction} />
        </FormSection>
      </div>
    </div>
  )
}
