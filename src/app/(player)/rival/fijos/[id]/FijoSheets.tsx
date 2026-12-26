'use client'

import { useId, useState, type FormEvent } from 'react'
import { fijoSlotLabel, leaveText, WEEKDAYS } from '@/modules/rival/fijo-display'
import type { FijoMember, FijoSummary } from '@/modules/rival/fijo.types'
import type {
  LeaveFijoAction,
  SetFijoAdminAction,
  RemoveFijoMemberAction,
  RenameFijoAction,
  SetFijoSlotAction,
} from '../../fijo-actions'
import { PersonMenuSheet, useReturnFocus, type SafetyActions } from '../../safety/PersonSheets'
import { ConfirmStepSheet } from '../../stadium/ConfirmStepSheet'
import { SheetError, useSheetAction } from '../../stadium/sheet-action'
import { StadiumSheet } from '../../stadium/StadiumSheet'

const NAME_MAX = 24

type Step = 'main' | 'slot' | 'leave'

const TITLES: Record<Step, string> = {
  main: 'Ajustes del Fijo',
  slot: '¿Cuándo juegan ahora?',
  leave: '¿Salir del grupo?',
}

/** Ajustes del Fijo, con sus dos pasos: cambiar día y hora, y salir (maquetas 1H a 1J). */
export function SettingsSheet({
  summary,
  onClose,
  renameAction,
  setSlotAction,
  leaveAction,
}: {
  summary: FijoSummary
  onClose: () => void
  renameAction: RenameFijoAction
  setSlotAction: SetFijoSlotAction
  leaveAction: LeaveFijoAction
}) {
  const [step, setStep] = useState<Step>('main')
  const current = summary.nameIsCustom ? summary.name : ''
  const [name, setName] = useState(current)
  const [weekday, setWeekday] = useState(summary.weekday)
  const [time, setTime] = useState(summary.localTime)
  const { error, pending, run, clear } = useSheetAction()
  const ids = useId()

  function go(next: Step) {
    clear()
    setStep(next)
  }

  function saveName(e: FormEvent) {
    e.preventDefault()
    run(() => renameAction(summary.id, name), onClose)
  }

  return (
    <StadiumSheet
      open
      onOpenChange={(o) => {
        if (!o) onClose()
      }}
      title={TITLES[step]}
      {...(step === 'leave' ? { description: leaveText(summary) } : {})}
    >
      {step === 'main' ? (
        <form onSubmit={saveName} className="rs-stack" noValidate>
          {summary.isAdmin ? (
            <>
              <div className="rs-field">
                <div className="flex items-baseline justify-between">
                  <label htmlFor={ids}>Nombre del grupo</label>
                  <span className="rs-label" aria-hidden="true">
                    {name.length}/{NAME_MAX}
                  </span>
                </div>
                <input
                  id={ids}
                  className="rs-input"
                  value={name}
                  maxLength={NAME_MAX}
                  placeholder={fijoSlotLabel(summary)}
                  autoComplete="off"
                  onChange={(e) => setName(e.target.value)}
                  aria-describedby={`${ids}-hint`}
                />
                <p id={`${ids}-hint`} className="rs-hint">
                  Poné un nombre de equipo, no de una persona.
                </p>
              </div>
              <SheetError error={error} />
              {/* Pegado al campo y solo si cambió: abajo de "Salir" no se sabía qué guardaba. */}
              {name.trim() === current ? null : (
                <button type="submit" className="rs-cta" disabled={pending} aria-busy={pending}>
                  {pending ? 'Guardando…' : 'Guardar el nombre'}
                </button>
              )}
              <button type="button" className="rs-menu-item" onClick={() => go('slot')}>
                Día y hora <small>{fijoSlotLabel(summary)} ›</small>
              </button>
            </>
          ) : (
            <p className="rs-hint">El nombre, el día y la hora los cambia un admin del grupo.</p>
          )}
          <button
            type="button"
            className="rs-menu-item rs-menu-item--danger"
            onClick={() => go('leave')}
          >
            Salir del grupo
          </button>
        </form>
      ) : null}

      {step === 'slot' ? (
        <div className="rs-stack">
          <div className="rs-chips" role="group" aria-label="Día">
            {WEEKDAYS.map((label, i) => (
              <button
                key={label}
                type="button"
                className="rs-pill"
                aria-pressed={weekday === i + 1}
                onClick={() => setWeekday(i + 1)}
              >
                {label.slice(0, 3)}
              </button>
            ))}
          </div>
          <div className="rs-field">
            <label htmlFor={`${ids}-time`}>Hora</label>
            <input
              id={`${ids}-time`}
              type="time"
              className="rs-input"
              value={time}
              onChange={(e) => setTime(e.target.value)}
            />
          </div>
          <p className="rs-hint">
            Vale para las próximas fechas. La que ya está armada queda como está. Esto no cambia el
            turno en el complejo: avisales aparte.
          </p>
          <SheetError error={error} />
          <button
            type="button"
            className="rs-cta"
            disabled={pending || !time}
            aria-busy={pending}
            onClick={() => run(() => setSlotAction(summary.id, weekday, time.slice(0, 5)), onClose)}
          >
            {pending ? 'Guardando…' : 'Guardar'}
          </button>
          <button type="button" className="rs-ghost" onClick={() => go('main')}>
            Volver
          </button>
        </div>
      ) : null}

      {step === 'leave' ? (
        <div className="rs-stack">
          <SheetError error={error} />
          <button
            type="button"
            className="rs-ghost rs-ghost--danger"
            disabled={pending}
            aria-busy={pending}
            onClick={() => run(() => leaveAction(summary.id), onClose)}
          >
            {pending ? 'Saliendo…' : 'Sí, salir'}
          </button>
          <button type="button" className="rs-ghost" onClick={() => go('main')}>
            Volver
          </button>
        </div>
      ) : null}
    </StadiumSheet>
  )
}

type MemberChange = 'admin' | 'unadmin' | 'remove'

/** Lo que dice cada segundo paso. Ninguno de los tres se deshace solo. */
function changeCopy(change: MemberChange, name: string) {
  if (change === 'admin') {
    return {
      title: `¿Hacer admin a ${name}?`,
      description:
        'Va a poder cambiar el nombre, el día y la hora, y sacar gente del grupo, también a vos.',
      confirmLabel: 'Sí, hacer admin',
    }
  }
  if (change === 'unadmin') {
    return {
      title: `¿Quitarle el admin a ${name}?`,
      description: 'Sigue en el grupo, sin poder cambiarlo ni sacar gente.',
      confirmLabel: 'Sí, quitar admin',
    }
  }
  return {
    title: `¿Sacar a ${name} del grupo?`,
    description:
      'Deja de ver la tabla y el historial, y sale de las fechas que todavía no se jugaron, con sus invitados. Si era titular, sube el primero del banco. Vuelve, con todo lo que jugó, cuando toca «Voy» en otra fecha.',
    confirmLabel: 'Sí, sacar del grupo',
  }
}

/** El menú de una persona del grupo (maqueta 1G): bloquear y denunciar, y lo del admin. */
export function MemberSheet({
  fijoId,
  member,
  onClose,
  setAdminAction,
  removeAction,
  canManage,
  safety,
}: {
  fijoId: string
  member: FijoMember
  onClose: () => void
  setAdminAction: SetFijoAdminAction
  removeAction: RemoveFijoMemberAction
  canManage: boolean
  safety?: SafetyActions | undefined
}) {
  useReturnFocus()
  const [change, setChange] = useState<MemberChange | null>(null)

  if (change) {
    return (
      <ConfirmStepSheet
        {...changeCopy(change, member.nickname)}
        pendingLabel="Guardando…"
        action={() =>
          change === 'remove'
            ? removeAction(fijoId, member.memberId)
            : setAdminAction(fijoId, member.memberId, change === 'admin')
        }
        onDone={onClose}
        onBack={() => setChange(null)}
      />
    )
  }
  return (
    <PersonMenuSheet
      person={{ kind: 'fijo_member', ref: member.memberId, code: null }}
      name={member.nickname}
      safety={safety}
      onClose={onClose}
      extra={
        canManage ? (
          <div>
            <button
              type="button"
              className="rs-menu-item"
              onClick={() => setChange(member.isAdmin ? 'unadmin' : 'admin')}
            >
              {member.isAdmin ? 'Quitar admin' : 'Hacer admin'}
            </button>
            <button
              type="button"
              className="rs-menu-item rs-menu-item--danger"
              onClick={() => setChange('remove')}
            >
              Sacar del grupo
            </button>
          </div>
        ) : null
      }
    />
  )
}
