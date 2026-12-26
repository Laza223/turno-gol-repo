import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeftIcon, PlayIcon, StorefrontIcon } from '@phosphor-icons/react/ssr'
import { PageHeader } from '@/components/admin/PageHeader'
import { buttonVariants } from '@/components/ui/button'
import { centsToInputDisplay } from '@/lib/money'
import { cn } from '@/lib/utils'
import { listCourts } from '@/modules/courts/court.service'
import {
  isWizardComplete,
  readDraftCounts,
  resolveWizardStep,
  wizardHoursFrom,
} from '@/modules/onboarding/onboarding.service'
import { WIZARD_FORMATS } from '@/modules/onboarding/onboarding.schema'
import { hh, INTAKE_LABEL, realPrice } from '@/modules/onboarding/onboarding-summary'
import { getDraftTenant } from '@/modules/sales/draft.service'
import type { SalesPaths } from '@/modules/sales/draft-steps'
import type { SalesActor } from '@/modules/sales/sales-actor'
import type { ActionResult } from '@/shared/types/action-result'
import type { IssueHandoffState } from '@/server/sales/draft-actions'
import type { CourtRow } from '@/modules/courts/court.types'
import type { TenantRow, TenantSettings } from '@/modules/tenants/tenant.types'
import { withTenantContext } from '@/shared/db/client'
import { getOpenHandoff } from '@/modules/sales/handoff.service'
import { formatShortDateTime } from '@/app/(super-admin)/super-admin/_components/sa-format'
import { DiscardDraftButton } from './discard-draft-button'
import { HandoffPanel } from './handoff-panel'

export type DraftDetailActions = {
  issue: (prev: IssueHandoffState, formData: FormData) => Promise<IssueHandoffState>
  revoke: () => Promise<ActionResult>
  discard: () => Promise<ActionResult>
}

function Block({
  title,
  children,
  changes,
}: {
  title: string
  children: React.ReactNode
  changes: { href: string; label: string }[]
}) {
  return (
    <section className="rounded-xl border border-border bg-card p-4">
      <h2 className="text-sm font-semibold text-muted-foreground">{title}</h2>
      <div className="mt-1.5 space-y-0.5 text-base text-foreground">{children}</div>
      <div className="mt-2 flex flex-wrap gap-x-2">
        {changes.map((c) => (
          <Link
            key={c.href}
            href={c.href}
            className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }), '-ml-3 h-11 md:h-9')}
          >
            {c.label}
          </Link>
        ))}
      </div>
    </section>
  )
}

/**
 * Ficha del borrador: lo cargado hasta ahora, con "Cambiar" hacia cada paso. La usan
 * el super admin y el vendedor; `getDraftTenant` con el actor decide si lo puede ver
 * (el borrador de otro vendedor da 404).
 */
export async function DraftDetailView({
  id,
  actor,
  paths,
  backLabel,
  actions,
}: {
  id: string
  actor: SalesActor
  paths: SalesPaths
  backLabel: string
  actions: DraftDetailActions
}) {
  const tenant = await getDraftTenant(id, actor)
  if (!tenant) notFound()

  const settings = tenant.settings as TenantSettings
  const complete = isWizardComplete(settings)
  const courts = (await withTenantContext(id, (tx) => listCourts(id, tx))).filter(
    (c) => c.status === 'online',
  )
  const openHandoff = await getOpenHandoff(id)

  return (
    <div className="space-y-4 lg:space-y-6">
      <PageHeader
        variant="plain"
        title={tenant.name}
        subtitle={
          complete
            ? 'Listo para mostrar. No lo ve nadie hasta que se lo entregás al dueño.'
            : 'Faltan datos. No lo ve nadie hasta que se lo entregás al dueño.'
        }
        back={
          <Link
            href={paths.base}
            className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground hover:underline"
          >
            <ArrowLeftIcon className="h-4 w-4" aria-hidden="true" />
            {backLabel}
          </Link>
        }
        icon={
          <StorefrontIcon
            className="h-6 w-6 text-emerald-700 dark:text-emerald-400"
            aria-hidden="true"
          />
        }
      />

      {!complete && openHandoff && (
        <p className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-foreground">
          El link para {openHandoff.ownerEmail} queda en pausa hasta que termines de cargar. Cuando
          termines, el mismo link vuelve a andar.
        </p>
      )}

      {!complete && (
        <Link
          href={paths.step(id, resolveWizardStep(settings))}
          className={cn(buttonVariants(), 'h-12 w-full text-base sm:w-auto')}
        >
          Seguir cargando
        </Link>
      )}

      {/* Con datos a medio cargar también se puede mostrar: lo que falta lo completa la demo con
          valores de ejemplo y lo dice. */}
      <Link
        href={paths.demo(id)}
        className={cn(
          buttonVariants({ variant: complete ? 'default' : 'outline' }),
          'h-12 w-full gap-2 text-base sm:w-auto',
        )}
      >
        <PlayIcon className="h-4 w-4" aria-hidden="true" />
        Mostrar demo
      </Link>

      <DraftSummary
        id={id}
        paths={paths}
        tenant={tenant}
        settings={settings}
        complete={complete}
        courts={courts}
      />

      {complete && (
        <HandoffPanel
          tenantName={tenant.name}
          open={
            openHandoff && {
              ownerEmail: openHandoff.ownerEmail,
              expiresLabel: formatShortDateTime(openHandoff.expiresAt),
            }
          }
          issueAction={actions.issue}
          revokeAction={actions.revoke}
        />
      )}

      <DiscardDraftButton name={tenant.name} action={actions.discard} afterHref={paths.base} />
    </div>
  )
}

/** Lo cargado hasta ahora, bloque por bloque, con "Cambiar" hacia cada paso. */
function DraftSummary({
  id,
  paths,
  tenant,
  settings,
  complete,
  courts,
}: {
  id: string
  paths: SalesPaths
  tenant: TenantRow
  settings: TenantSettings
  complete: boolean
  courts: CourtRow[]
}) {
  const done = settings.onboarding_step ?? 1
  const counts = readDraftCounts(settings, courts)
  const formats = WIZARD_FORMATS.filter((f) => (counts[String(f)] ?? 0) > 0)
  const pending = settings.pending_setup ?? []
  const hours = settings.onboarding_draft_hours ?? wizardHoursFrom(tenant.openingHours)
  return (
    <div className="space-y-3">
      <Block title="Complejo" changes={[{ href: paths.step(id, 1), label: 'Cambiar' }]}>
        <p className="font-medium">{tenant.name}</p>
        <p className="text-muted-foreground">
          {tenant.address}, {tenant.city}, {tenant.province}
        </p>
      </Block>

      {done >= 2 && (
        <Block title="Canchas" changes={[{ href: paths.step(id, 2), label: 'Cambiar' }]}>
          {formats.map((f) => (
            <p key={f}>
              {counts[String(f)]} {counts[String(f)] === 1 ? 'cancha' : 'canchas'} de Fútbol {f}
            </p>
          ))}
        </Block>
      )}

      {done >= 3 && (
        <Block
          title="Horario y precios"
          changes={
            // Sin horario guardado no hay a qué ponerle precio: se cargan los dos, en orden.
            pending.length > 0
              ? [{ href: paths.step(id, 3), label: 'Cargar horario y precios' }]
              : [
                  { href: paths.step(id, 3), label: 'Cambiar horario' },
                  ...(done >= 4 ? [{ href: paths.step(id, 4), label: 'Cambiar precios' }] : []),
                ]
          }
        >
          <p>
            {pending.includes('hours')
              ? 'Horario sin cargar'
              : `Todos los días de ${hh(hours.openHour)} a ${hh(hours.closeHour)}`}
          </p>
          {formats.map((f) => {
            const said = settings.onboarding_draft_prices?.[String(f)]
            const price =
              realPrice(courts, f) ?? (said ? { day: said.dayPrice, night: undefined } : null)
            if (!price) {
              return pending.includes('prices') ? (
                <p key={f} className="text-muted-foreground">
                  Fútbol {f}: precio sin cargar
                </p>
              ) : null
            }
            return (
              <p key={f} className="text-muted-foreground">
                Fútbol {f}: ${centsToInputDisplay(price.day)}
                {price.night &&
                  `, desde las ${price.night.from} $${centsToInputDisplay(price.night.price)}`}
              </p>
            )
          })}
        </Block>
      )}

      {complete && (
        <Block title="Cómo trabaja" changes={[{ href: paths.step(id, 5), label: 'Cambiar' }]}>
          {settings.booking_intake && <p>{INTAKE_LABEL[settings.booking_intake]}</p>}
          <p className="text-muted-foreground">
            {settings.has_fixed_teams ? 'Con equipos fijos' : 'Sin equipos fijos'}
            {', '}
            {settings.canteen_enabled === false ? 'sin buffet o kiosco' : 'con buffet o kiosco'}
          </p>
        </Block>
      )}
    </div>
  )
}
