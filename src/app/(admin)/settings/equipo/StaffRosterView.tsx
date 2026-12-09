import {
  CheckIcon,
  LockIcon,
  ShieldCheckIcon,
  UserGearIcon,
  UsersIcon,
} from '@phosphor-icons/react/ssr'
import type { Icon } from '@phosphor-icons/react'
import { EmptyState } from '@/components/ui/empty-state'
import { ListCard, ListRow } from '@/components/ui/list-row'
import {
  STAFF_ROLES,
  STAFF_ROLE_LABELS,
  STAFF_ROLE_SPACES,
  STAFF_ROLE_TAGLINES,
  type StaffRole,
} from '@/modules/staff/roles'
import { TONE_TEXT, type StatusTone } from '@/lib/status-tone'
import { cn } from '@/lib/utils'
import { InviteStaffButton } from './InviteStaffButton'
import {
  ResendInviteButton,
  StaffActions,
  type DeactivateStaffAction,
  type ReactivateStaffAction,
  type ResendInviteAction,
  type UpdateStaffRoleAction,
} from './StaffActions'
import type { StaffActionResult } from './actions'

/** Firma de inviteStaffAction — DI, ver ReservasPolicyForm.tsx. */
type InviteStaffAction = (formData: FormData) => Promise<StaffActionResult>

export type StaffRosterMember = {
  memberId: string
  staffUserId: string
  firstName: string
  lastName: string
  email: string
  role: StaffRole
  isActive: boolean
  lastLoginAt: Date | null
}

type Props = {
  members: StaffRosterMember[]
  /** staffUserId del actor logueado — oculta sus propias StaffActions y marca "(vos)". */
  staffUserId: string
  /** Feature flag 'tournaments' resuelto server-side para este complejo (equipo/page.tsx). */
  tournamentsEnabled: boolean
  inviteAction: InviteStaffAction
  deactivateAction: DeactivateStaffAction
  reactivateAction: ReactivateStaffAction
  resendInviteAction: ResendInviteAction
  updateRoleAction: UpdateStaffRoleAction
}

/** Mismo criterio que `StaffStatusBadge` (status-visual.tsx): invitado que nunca
 *  aceptó (isActive=true desde que se crea la invitación, F-024). */
function isPendingInvite(member: Pick<StaffRosterMember, 'isActive' | 'lastLoginAt'>): boolean {
  return member.isActive && !member.lastLoginAt
}

/**
 * "Qué ve cada persona" (rediseño Equipo, decisión confirmada del dueño):
 * grid con los espacios del panel que abre cada rol fijo, ANTES de la lista
 * de miembros. Fuente de espacios: `STAFF_ROLE_SPACES` (roles.ts), espejo
 * manual de `NAV_ITEMS`/`CONFIG_ITEM` en `admin-sidebar.tsx` (ese archivo es
 * 'use client' y no es importable desde un módulo de dominio). Torneos se
 * omite ENTERO (ni check ni lock, para los dos roles) si el feature flag
 * está apagado para el tenant.
 */
function RoleSpacesCard({ tournamentsEnabled }: { tournamentsEnabled: boolean }) {
  const spaces = STAFF_ROLE_SPACES.filter(
    (space) => !space.requiresTournaments || tournamentsEnabled,
  )

  return (
    <ListCard title="Qué ve cada persona" bare>
      <div className="grid grid-cols-1 divide-y divide-border md:grid-cols-2 md:divide-x md:divide-y-0">
        {STAFF_ROLES.map((role) => {
          const RoleIcon = ROLE_ICONS[role]
          return (
            <div key={role} className="p-4 lg:p-5">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <RoleIcon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                {STAFF_ROLE_LABELS[role]}
              </h3>
              <p className="mt-1 text-sm text-muted-foreground">{STAFF_ROLE_TAGLINES[role]}</p>
              <ul className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2">
                {spaces.map((space) => {
                  const accessible = !space.adminOnly || role === 'admin'
                  return (
                    <li key={space.label} className="flex items-center gap-1.5 text-sm">
                      {accessible ? (
                        <CheckIcon
                          className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400"
                          aria-hidden="true"
                        />
                      ) : (
                        <LockIcon
                          className="h-4 w-4 shrink-0 text-muted-foreground"
                          aria-hidden="true"
                        />
                      )}
                      <span className={accessible ? 'text-foreground' : 'text-muted-foreground'}>
                        {space.label}
                      </span>
                    </li>
                  )
                })}
              </ul>
            </div>
          )
        })}
      </div>
    </ListCard>
  )
}

const ROLE_ICONS: Record<StaffRole, Icon> = { admin: ShieldCheckIcon, manager: UsersIcon }

/** Estado de la cuenta en la lista: solo se dice lo que no es "activo" (F-024). */
function memberStatus(
  member: Pick<StaffRosterMember, 'isActive' | 'lastLoginAt'>,
): { text: string; tone: StatusTone } | undefined {
  if (!member.isActive) return { text: 'Sin acceso', tone: 'neutral' }
  if (isPendingInvite(member)) return { text: 'Invitación pendiente', tone: 'warning' }
  return undefined
}

/**
 * Vista Equipo (solo-admin, roles 026), extraída de staff/page.tsx: roster
 * en una tarjeta de lista (un renglón por persona: rol en la línea gris, franja y
 * palabra si no está activo) y StaffActions por fila (salvo la propia). Server Actions inyectadas por prop — ver ReservasPolicyForm.tsx.
 *
 * Sin `PageHeader` propio: el nombre de la vista lo dice la barra superior
 * (`SettingsHeader`, equipo/page.tsx) y el botón de invitar cuelga de su prop
 * `actions` — ver `InviteStaffButton` en equipo/page.tsx.
 */
export function StaffRosterView({
  members,
  staffUserId,
  tournamentsEnabled,
  inviteAction,
  deactivateAction,
  reactivateAction,
  resendInviteAction,
  updateRoleAction,
}: Props) {
  const activeAdminCount = members.filter((m) => m.isActive && m.role === 'admin').length

  return (
    <div className="space-y-3 lg:space-y-6">
      <RoleSpacesCard tournamentsEnabled={tournamentsEnabled} />

      {members.length === 0 ? (
        <EmptyState
          icon={UserGearIcon}
          title="Todavía no invitaste a nadie"
          description="Sumá un encargado o a otro dueño para manejar el complejo juntos."
          action={<InviteStaffButton inviteAction={inviteAction} label="Invitar a alguien" />}
        />
      ) : (
        <ListCard
          title="Tu equipo"
          meta={`${members.length} ${members.length === 1 ? 'persona' : 'personas'}`}
        >
          {members.map((m) => {
            const isSelf = m.staffUserId === staffUserId
            const status = memberStatus(m)
            return (
              <ListRow
                key={m.memberId}
                title={
                  <>
                    {m.firstName} {m.lastName}
                    {isSelf && <span className="ml-2 text-xs text-muted-foreground">(vos)</span>}
                  </>
                }
                subtitle={`${STAFF_ROLE_LABELS[m.role]} · ${m.email}`}
                tone={status?.tone}
                below={
                  status && (
                    <span className={cn('text-xs font-medium', TONE_TEXT[status.tone])}>
                      {status.text}
                    </span>
                  )
                }
                aside={
                  isSelf ? undefined : (
                    <StaffActions
                      member={{
                        memberId: m.memberId,
                        email: m.email,
                        firstName: m.firstName,
                        lastName: m.lastName,
                        isActive: m.isActive,
                        lastLoginAt: m.lastLoginAt,
                        role: m.role,
                      }}
                      currentUserStaffId={staffUserId}
                      activeAdminCount={activeAdminCount}
                      deactivateAction={deactivateAction}
                      reactivateAction={reactivateAction}
                      resendInviteAction={resendInviteAction}
                      updateRoleAction={updateRoleAction}
                    />
                  )
                }
                actions={
                  !isSelf && isPendingInvite(m) ? (
                    <ResendInviteButton email={m.email} resendInviteAction={resendInviteAction} />
                  ) : undefined
                }
              />
            )
          })}
        </ListCard>
      )}
    </div>
  )
}
