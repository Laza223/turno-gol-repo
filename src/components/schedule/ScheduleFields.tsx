'use client'

import { Fragment, useState } from 'react'
import { CaretDownIcon, MoonIcon } from '@phosphor-icons/react/ssr'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { FormField, FormSection } from '@/components/ui/form-field'
import { Input } from '@/components/ui/input'
import { Notice } from '@/components/ui/notice'
import { cn } from '@/lib/utils'
import { DAY_KEYS, DAY_LABELS_LONG, type DayKey } from '@/shared/time/week-days'
import { effectiveCloseMins, END_OF_DAY_MINS } from '@/shared/time/operating-day'
import { effectiveDay, needsNextDayHint, type ScheduleView } from '@/lib/schedule/schedule-view'

type Props = {
  view: ScheduleView
  onViewChange: (view: ScheduleView) => void
}

/** Abre === cierra: se guarda como 24 horas (no se bloquea, solo se avisa). Texto de ayuda. */
function SameTimeHint({ className }: { className?: string }) {
  return (
    <p className={cn('text-[13px] leading-snug text-muted-foreground', className)}>
      Abre y cierra a la misma hora: queda abierto las 24 horas.
    </p>
  )
}

/**
 * Resumen legible de las excepciones por día respecto al horario general —
 * summary del Collapsible en modo derivado (/settings/horarios):
 * "Sábado 15:00–02:00 · Domingo cerrado". Sin excepciones, avisa que rige el
 * horario general para los 7 días.
 */
function describeExceptions(view: ScheduleView): string {
  const exceptions = DAY_KEYS.filter((day) => view.days[day].mode !== 'general')
  if (exceptions.length === 0) return 'Todos los días con el horario general'
  return exceptions
    .map((day) => {
      const d = view.days[day]
      const label = DAY_LABELS_LONG[day]
      return d.mode === 'closed' ? `${label} cerrado` : `${label} ${d.open}–${d.close}`
    })
    .join(' · ')
}

type DayRowProps = {
  day: DayKey
  view: ScheduleView
  /** Alguna jornada de la semana cierra pasada la medianoche (se deriva de los horarios). */
  closesNextDay: boolean
  /** Con el editor "Horario propio" abierto. */
  expanded: boolean
  onToggle: (open: boolean) => void
  onPersonalize: () => void
  onReset: () => void
  onChange: (patch: Partial<ScheduleView['days'][DayKey]>) => void
}

/** Badge del cierre que cruza a la madrugada del día siguiente. */
function NextDayBadge() {
  return (
    <Badge
      variant="outline"
      className="whitespace-nowrap text-xs"
      title="Este cierre cruza a la madrugada del día siguiente"
    >
      +1 día
    </Badge>
  )
}

/**
 * ¿La jornada de este día termina pasada la medianoche? Mismo criterio que effectiveCloseMins
 * (operating-day.ts): con "Cierra después de medianoche" activo, un cierre <= apertura (excepto
 * '00:00', que YA es fin de día) cruza a la madrugada del día calendario siguiente.
 */
function crossesIntoNextDay(view: ScheduleView, day: DayKey, closesNextDay: boolean): boolean {
  const eff = effectiveDay(view, day)
  return (
    view.days[day].mode !== 'closed' &&
    closesNextDay &&
    effectiveCloseMins(eff.open, eff.close, closesNextDay) > END_OF_DAY_MINS
  )
}

/** Lo que dice debajo del nombre del día: "Cerrado", "Horario propio" o su horario. */
function dayStatus(view: ScheduleView, day: DayKey, expanded: boolean): string {
  const d = view.days[day]
  if (d.mode === 'closed') return 'Cerrado'
  if (expanded) return 'Horario propio'
  return d.mode === 'custom'
    ? `${d.open} a ${d.close}`
    : `${view.general.open} a ${view.general.close}`
}

/** Un día con horario propio que abre y cierra a la misma hora (queda abierto las 24 horas). */
function isOwnAllDay(view: ScheduleView, day: DayKey): boolean {
  const eff = effectiveDay(view, day)
  return view.days[day].mode === 'custom' && eff.open !== '' && eff.open === eff.close
}

/** El editor "Horario propio" de un día: abre, cierra y el "+1 día" si cruza la medianoche. */
function DayEditor({
  label,
  day,
  nextDay,
  onChange,
}: {
  label: string
  day: ScheduleView['days'][DayKey]
  nextDay: boolean
  onChange: (patch: Partial<ScheduleView['days'][DayKey]>) => void
}) {
  return (
    <div className="flex flex-wrap items-center gap-2 pt-1 pb-1 pl-7 animate-in fade-in slide-in-from-top-1 duration-200">
      <Input
        type="time"
        value={day.open}
        onChange={(e) => onChange({ open: e.target.value })}
        aria-label={`${label}: abre`}
        className="w-28 px-2 text-center"
      />
      <span className="text-sm text-muted-foreground">a</span>
      <Input
        type="time"
        value={day.close}
        onChange={(e) => onChange({ close: e.target.value })}
        aria-label={`${label}: cierra`}
        className="w-28 px-2 text-center"
      />
      {nextDay && <NextDayBadge />}
    </div>
  )
}

/** El nombre del día y, debajo, su horario (o "Cerrado"), con "+1 día" si cruza la medianoche. */
function DayLabel({
  label,
  closed,
  status,
  nextDay,
}: {
  label: string
  closed: boolean
  status: string
  nextDay: boolean
}) {
  return (
    <span className="min-w-0">
      <span
        className={cn(
          'block text-sm font-medium',
          closed ? 'text-muted-foreground' : 'text-foreground',
        )}
      >
        {label}
      </span>
      <span className="flex flex-wrap items-center gap-1.5 text-[13px] leading-snug text-muted-foreground tabular-nums">
        {status}
        {/* Texto y no badge: a 390 px el badge no entraba al lado del horario. */}
        {nextDay && (
          <span
            className="font-medium text-foreground"
            title="Este cierre cruza a la madrugada del día siguiente"
          >
            +1 día
          </span>
        )}
      </span>
    </span>
  )
}

/**
 * Renglón de un día en "Días con otro horario" (formularios, 2026-12-04: un renglón por día,
 * separados por una línea fina, sin una caja por día): abierto o cerrado y, si se abre, su editor.
 * El nombre y el horario van en dos líneas, así "Miércoles", el horario y "Personalizar" entran a
 * 390 px sin partirse.
 */
function DayRow({
  day,
  view,
  closesNextDay,
  expanded,
  onToggle,
  onPersonalize,
  onReset,
  onChange,
}: DayRowProps) {
  const d = view.days[day]
  const label = DAY_LABELS_LONG[day]
  const closed = d.mode === 'closed'
  const crossesMidnight = crossesIntoNextDay(view, day, closesNextDay)

  return (
    <li className="py-2 first:pt-0 last:pb-0">
      <div className="flex items-center justify-between gap-3">
        {/* Envuelto en <label>: tocar el nombre del día también lo abre o lo cierra, y el área
            tocable mide 44 px de alto. aria-label en el input sigue siendo el nombre accesible
            (gana sobre el texto del label), sin anuncio duplicado. */}
        <label className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-3">
          <input
            type="checkbox"
            checked={!closed}
            onChange={(e) => onToggle(e.target.checked)}
            aria-label={`${label} abierto`}
            className="h-4 w-4 shrink-0 cursor-pointer rounded border-border text-emerald-600 accent-emerald-600"
          />
          <DayLabel
            label={label}
            closed={closed}
            status={dayStatus(view, day, expanded)}
            nextDay={crossesMidnight && !expanded}
          />
        </label>

        {!closed && (
          <Button
            type="button"
            // Botón de texto, subrayado (rediseño de botones 2026-12-03, 11A).
            variant="link"
            size="sm"
            onClick={expanded ? onReset : onPersonalize}
          >
            {expanded ? 'Restablecer' : 'Personalizar'}
          </Button>
        )}
      </div>

      {/* El editor de este día, solo abierto (H165 — el disclosure ya no lo decide el `mode`,
          sino `expanded`; "Personalizar" siempre lleva a mode 'custom'). */}
      {!closed && expanded && (
        <DayEditor label={label} day={d} nextDay={crossesMidnight} onChange={onChange} />
      )}
      {isOwnAllDay(view, day) && <SameTimeHint className="pt-1 pl-7" />}
    </li>
  )
}

/**
 * Campos del form de horarios "general + excepciones" (pages/horarios-precios.md
 * §2), compartidos por /settings/horarios y el wizard de onboarding. Controlado:
 * el estado vive en el form contenedor. Expande los valores efectivos a los 7
 * días vía hidden inputs — los names `${day}_open/_close/_closed` son el
 * contrato con horariosFormDataToInput().
 *
 * `closesNextDay` (día operativo) ya NO es un campo editable acá: se DERIVA
 * siempre de los pares open/close de los días (`deriveClosesNextDay` en
 * opening-hours.schema.ts es quien realmente decide qué se persiste). El
 * checkbox manual que existía existió hasta el rediseño de Configuración
 * (2026-09) tanto acá como en el wizard de onboarding — se sacó de los dos
 * lugares a la vez: un checkbox que el server podía terminar ignorando (si no
 * coincidía con lo que los horarios cargados amerita) es peor que no tenerlo.
 */
export function ScheduleFields({ view, onViewChange }: Props) {
  const effectiveClosesNextDay = needsNextDayHint(view, false)
  function setGeneral(field: 'open' | 'close', value: string) {
    onViewChange({ ...view, general: { ...view.general, [field]: value } })
  }

  function setDay(day: DayKey, patch: Partial<ScheduleView['days'][DayKey]>) {
    onViewChange({
      ...view,
      days: { ...view.days, [day]: { ...view.days[day], ...patch } },
    })
  }

  function toggleOpen(day: DayKey, open: boolean) {
    if (!open) {
      setDay(day, { mode: 'closed' })
      return
    }
    const d = view.days[day]
    const matchesGeneral = d.open === view.general.open && d.close === view.general.close
    setDay(day, { mode: matchesGeneral ? 'general' : 'custom' })
  }

  // H165: el editor por día (inputs "Horario propio") es un disclosure propio,
  // desacoplado del `mode` — antes un día que YA traía horario custom (ej. el
  // fin de semana en el seed) nacía con la fila expandida mientras el resto
  // arrancaba colapsado con "Personalizar": misma lista, dos estructuras
  // visuales distintas para el mismo tipo de fila (Nielsen #4). Todas arrancan
  // colapsadas por igual; "Personalizar" es lo único que abre el editor.
  const [expandedDays, setExpandedDays] = useState<ReadonlySet<DayKey>>(() => new Set())

  function personalizeDay(day: DayKey) {
    const d = view.days[day]
    if (d.mode === 'general') {
      setDay(day, { mode: 'custom', open: view.general.open, close: view.general.close })
    }
    setExpandedDays((prev) => new Set(prev).add(day))
  }

  function resetDay(day: DayKey) {
    setDay(day, { mode: 'general' })
    setExpandedDays((prev) => {
      const next = new Set(prev)
      next.delete(day)
      return next
    })
  }

  // Disclosure progresivo solo para el caso virgen: si el complejo YA tiene
  // excepciones por día o cierre post-medianoche, esconder esa config detrás
  // de un click se leería como "¿dónde se fue mi horario?" — arranca abierto.
  const hasAdvancedConfig =
    effectiveClosesNextDay || DAY_KEYS.some((day) => view.days[day].mode !== 'general')

  return (
    <>
      {/* Valores efectivos por día: contrato de persistencia (spec §2.3). */}
      {DAY_KEYS.map((day) => {
        const e = effectiveDay(view, day)
        return (
          <Fragment key={day}>
            <input type="hidden" name={`${day}_open`} value={e.open} />
            <input type="hidden" name={`${day}_close`} value={e.close} />
            {e.closed && <input type="hidden" name={`${day}_closed`} value="on" />}
          </Fragment>
        )
      })}

      {/* Horario general: el caso común son 2 campos, no 14. */}
      <FormSection
        title="Todos los días"
        description="Lo que ve el jugador y las horas que muestra la Grilla. Salvo los días con otro horario, abajo."
      >
        <div className="grid max-w-xs grid-cols-2 gap-3">
          <FormField label="Abre" htmlFor="general-open">
            <Input
              id="general-open"
              type="time"
              value={view.general.open}
              onChange={(e) => setGeneral('open', e.target.value)}
            />
          </FormField>
          <FormField label="Cierra" htmlFor="general-close">
            <Input
              id="general-close"
              type="time"
              value={view.general.close}
              onChange={(e) => setGeneral('close', e.target.value)}
            />
          </FormField>
        </div>
        {view.general.open !== '' && view.general.open === view.general.close && <SameTimeHint />}
        {/* Sin checkbox que activar: esto es la explicación de lo que ya se
            detectó en el horario cargado. */}
        {effectiveClosesNextDay && (
          <Notice tone="info" icon={MoonIcon}>
            Cerrás pasada la medianoche: los turnos de la madrugada aparecen dentro del día
            anterior, en la Grilla y en lo que ve el jugador.
          </Notice>
        )}
      </FormSection>

      {/* Secundarios (Fase 3 UX, progressive disclosure): el caso común es el
          horario general solo — las excepciones por día se pliegan bajo el título del bloque.
          Los hidden inputs de arriba (valores efectivos por día) quedan FUERA de este bloque a
          propósito: son el contrato de persistencia con horariosFormDataToInput() y tienen
          que serializar sin depender de que el usuario haya abierto el panel. */}
      <FormSection>
        <Collapsible defaultOpen={hasAdvancedConfig}>
          <CollapsibleTrigger className="group flex min-h-11 w-full items-center justify-between gap-3 rounded-md text-left focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring">
            <span className="min-w-0 space-y-0.5">
              <span className="block text-base font-semibold text-foreground">
                Días con otro horario
              </span>
              {/* `block` + `truncate`: el resumen no se sale de la tarjeta. */}
              <span className="block truncate text-sm text-muted-foreground">
                {describeExceptions(view)}
              </span>
            </span>
            <CaretDownIcon
              aria-hidden="true"
              className="h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200 group-data-[state=open]:rotate-180"
            />
          </CollapsibleTrigger>
          <CollapsibleContent className="pt-3">
            {/* Días: excepciones al general (Personalizar) o cerrados. */}
            <ul className="divide-y divide-border">
              {DAY_KEYS.map((day) => (
                <DayRow
                  key={day}
                  day={day}
                  view={view}
                  closesNextDay={effectiveClosesNextDay}
                  expanded={expandedDays.has(day)}
                  onToggle={(open) => toggleOpen(day, open)}
                  onPersonalize={() => personalizeDay(day)}
                  onReset={() => resetDay(day)}
                  onChange={(patch) => setDay(day, patch)}
                />
              ))}
            </ul>
          </CollapsibleContent>
        </Collapsible>
      </FormSection>
    </>
  )
}
