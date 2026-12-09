import type { LucideIcon } from 'lucide-react'
import { ListCard, ListRow } from '@/components/ui/list-row'
import { PlusBadge } from '@/components/ui/plus-badge'
import type { StatusTone } from '@/lib/status-tone'

type SettingsIndexItem = {
  label: string
  /** Qué hay adentro, en palabras del dueño. Una línea; se ve cuando no hay valor o hay un problema. */
  effect: string
  /** El valor de hoy, corto ("Sí · 6 días", "30 %", "Conectado"). */
  value?: string
  /** `warning` o `destructive` marcan un problema: franja y valor en ese color. */
  tone?: StatusTone
  /** Valor largo (un email). Se muestra igual, en la línea gris. */
  plainValue?: boolean
  /** Hay algo por completar: se marca como problema (ámbar). */
  alert?: boolean
  /** Es del paquete pago con IA: marca "Plus" al lado del nombre (DESIGN.md). */
  plus?: boolean
  /** Ya no se dibuja (los renglones van sin el cuadradito del ícono). */
  icon?: LucideIcon
  href: string
}

export type SettingsIndexGroup = {
  title: string
  lead: string
  icon: LucideIcon
  items: SettingsIndexItem[]
}

/**
 * Portada de Ajustes (2026-09-25; renglones con franja, 2026-12-05). Agrupa por consecuencia y
 * no por pantalla: lo que ve el jugador, cobrarle al jugador, lo que pagás a TurnoGol, vos y tu
 * equipo. Cada grupo es una tarjeta de lista; cada ajuste, un renglón que se toca entero, con
 * el valor de hoy en la línea gris. Solo donde hay un problema (Mercado Pago sin conectar, la
 * página incompleta, la baja) el renglón lleva franja y el valor en ese color.
 *
 * Solo presentación: la página arma los grupos con los valores reales.
 */
export function SettingsIndex({ groups }: { groups: SettingsIndexGroup[] }) {
  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 lg:items-start lg:gap-6">
      {groups.map((group) => (
        <ListCard
          key={group.title}
          title={
            <span className="flex items-center gap-2.5">
              <group.icon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
              {group.title}
            </span>
          }
        >
          {group.items.map((item) => {
            const problemTone = problemToneOf(item)
            return (
              <ListRow
                key={item.label}
                href={item.href}
                title={item.label}
                titleAside={item.plus ? <PlusBadge /> : undefined}
                subtitle={problemTone || !item.value ? item.effect : item.value}
                status={
                  problemTone && item.value ? { text: item.value, tone: problemTone } : undefined
                }
                tone={problemTone}
              />
            )
          })}
        </ListCard>
      ))}
    </div>
  )
}

/** Solo lo que anda mal marca el renglón: ámbar (falta algo) o rojo (la baja). */
function problemToneOf(item: SettingsIndexItem): StatusTone | null {
  if (item.alert) return 'warning'
  if (item.value && (item.tone === 'warning' || item.tone === 'destructive')) return item.tone
  return null
}
