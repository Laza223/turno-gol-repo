'use client'

import { startTransition, useState } from 'react'
import { ChipGroup } from '@/app/(public)/[slug]/components/ChipGroups'
import { Button } from '@/components/ui/button'
import { RadioChip, RadioChipGroup } from '@/components/ui/radio-chip'
import { GlassConfirmSheet } from '@/components/world/GlassConfirmSheet'
import { cn } from '@/lib/utils'
import { RIVAL_REPORT_REASON_LABELS } from '@/modules/rival/rival-display'
import { RIVAL_REPORT_REASONS, type RivalReportReason } from '@/modules/rival/rival.schema'
import type { ActionResult } from '@/shared/types/action-result'
import { RIVAL_GHOST_QUIET } from '../../rival-classes'

/** Firmas de las Server Actions (por prop, no por import: ver convenciones-stack). */
type ReportMatchAction = (matchId: string, reason: RivalReportReason) => Promise<ActionResult>
type ReportPlayerAction = (
  matchId: string,
  reportedPlayerId: string,
  reason: RivalReportReason,
) => Promise<ActionResult>

/** A quién se puede denunciar: las personas que esta vista le muestra a quien mira. */
export type ReportPerson = { playerId: string; name: string }

const THANKS = 'Gracias. Lo vamos a revisar.'
/** El valor del chip "El partido" (un `playerId` es un UUID: no choca). */
const MATCH = 'match'

/** El chip de motivo con la piel de vidrio (sobre la hoja `GlassConfirmSheet`). */
const REASON_CHIP =
  'min-h-12 rounded-2xl border-portal-inner-line bg-portal-inner text-[15px] text-portal-ink hover:bg-portal-bar-on focus-visible:ring-2 focus-visible:ring-portal-green focus-visible:ring-offset-0 data-[state=checked]:border-portal-green data-[state=checked]:bg-portal-slot [&>span:first-child]:border-portal-soft [&>span:first-child]:group-data-[state=checked]:border-portal-green [&>span:first-child_span]:bg-portal-green [&>span:last-child>span]:text-portal-ink'

/**
 * La denuncia: UNA entrada discreta al final de la vista, no una bandera al lado de cada persona.
 * La hoja pregunta qué se denuncia solo si hay más de una respuesta posible (el partido o alguien
 * del plantel) y después el motivo. `reportMatchAction` falta para el organizador (no denuncia su
 * propio partido); `people` llega vacío donde la vista no muestra personas. Sin nada que denunciar
 * no se dibuja. Ya enviada, queda el agradecimiento y se puede volver a abrir.
 */
export function ReportEntry({
  matchId,
  people = [],
  reportMatchAction,
  reportPlayerAction,
}: {
  matchId: string
  people?: ReportPerson[]
  reportMatchAction?: ReportMatchAction
  reportPlayerAction?: ReportPlayerAction
}) {
  const persons = reportPlayerAction ? people : []
  const targets = [
    ...(reportMatchAction ? [{ value: MATCH, label: 'El partido' }] : []),
    ...persons.map((p) => ({ value: p.playerId, label: p.name })),
  ]
  // Con una sola respuesta posible no se pregunta: ya viene elegida.
  const only = targets.length === 1 ? targets[0]!.value : ''
  const [open, setOpen] = useState(false)
  const [target, setTarget] = useState(only)
  const [reason, setReason] = useState('')
  const [sent, setSent] = useState(false)

  if (targets.length === 0) return null

  const onlyMatch = only === MATCH
  // "El partido no existe" no aplica a una persona.
  const reasons = RIVAL_REPORT_REASONS.filter(
    (r) => target === MATCH || target === '' || r !== 'not_exists',
  )
  const label = onlyMatch ? 'Denunciar el partido' : 'Denunciar'

  function pickTarget(next: string) {
    setTarget(next)
    if (next !== MATCH && reason === 'not_exists') setReason('')
  }

  async function confirm(): Promise<ActionResult> {
    if (target === '') return { success: false, error: 'Elegí qué querés denunciar.' }
    const picked = reasons.find((r) => r === reason)
    if (!picked) return { success: false, error: 'Elegí el motivo.' }
    let res: ActionResult
    if (target === MATCH) {
      if (!reportMatchAction) return { success: false, error: 'Elegí qué querés denunciar.' }
      res = await reportMatchAction(matchId, picked)
    } else {
      if (!reportPlayerAction) return { success: false, error: 'Elegí qué querés denunciar.' }
      res = await reportPlayerAction(matchId, target, picked)
    }
    if (res.success) startTransition(() => setSent(true))
    return res
  }

  return (
    // Aparte de las acciones propias: una línea y aire, para que nadie la toque buscando "Me bajo".
    <div className="grid gap-2">
      <hr className="rv-rule" />
      {sent && (
        <p role="status" className="rv-small text-center">
          {THANKS}
        </p>
      )}
      <Button
        type="button"
        variant="pill-link"
        size="pill-sm"
        onClick={() => setOpen(true)}
        className={cn(RIVAL_GHOST_QUIET, 'justify-self-center')}
      >
        {label}
      </Button>
      <GlassConfirmSheet
        open={open}
        onOpenChange={(next) => {
          setOpen(next)
          if (!next) {
            setTarget(only)
            setReason('')
          }
        }}
        title={label}
        description="Lo revisamos nosotros. A quien denuncies no le avisamos."
        confirmLabel="Enviar denuncia"
        cancelLabel="Volver"
        onConfirm={confirm}
      >
        {targets.length > 1 && (
          <div className="grid gap-2">
            <p className="ri-q">¿Qué querés denunciar?</p>
            <ChipGroup
              label="Qué querés denunciar"
              options={targets}
              value={target}
              onChange={pickTarget}
              alwaysWrap
              glass
            />
          </div>
        )}
        <div className="grid gap-2">
          <p className="ri-q">¿Por qué?</p>
          <RadioChipGroup aria-label="Motivo" value={reason} onValueChange={setReason}>
            {reasons.map((r) => (
              <RadioChip key={r} value={r} className={REASON_CHIP}>
                {RIVAL_REPORT_REASON_LABELS[r]}
              </RadioChip>
            ))}
          </RadioChipGroup>
        </div>
      </GlassConfirmSheet>
    </div>
  )
}
