'use client'

import { useId, useState, type FormEvent } from 'react'
import { fijoSlotLabel, leaveText, WEEKDAYS } from '@/modules/rival/fijo-display'
import type { FijoMember, FijoSummary } from '@/modules/rival/fijo.types'
import type {
  LeaveFijoAction,
  MakeFijoAdminAction,
  RemoveFijoMemberAction,
  RenameFijoAction,
  SetFijoSlotAction,
} from '../../fijo-actions'
import { PersonMenuSheet, type SafetyActions } from '../../safety/PersonSheets'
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
          <SheetError error={error} />
          {summary.isAdmin ? (
            <button
              type="submit"
              className="rs-cta"
              disabled={pending || name.trim() === current}
              aria-busy={pending}
            >
              {pending ? 'Guardando…' : 'Guardar'}
            </button>
          ) : null}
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
            Vale para las próximas fechas. La que ya está armada queda como está.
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

/** El menú de una persona del grupo (maqueta 1G): bloquear y denunciar, y lo del admin. */
export function MemberSheet({
  fijoId,
  member,
  onClose,
  makeAdminAction,
  removeAction,
  canManage,
  safety,
}: {
  fijoId: string
  member: FijoMember
  onClose: () => void
  makeAdminAction: MakeFijoAdminAction
  removeAction: RemoveFijoMemberAction
  canManage: boolean
  safety?: SafetyActions | undefined
}) {
  return (
    <PersonMenuSheet
      person={{ kind: 'fijo_member', ref: member.memberId, code: null }}
      name={member.nickname}
      safety={safety}
      onClose={onClose}
      extra={
        canManage ? (
          <AdminItems
            fijoId={fijoId}
            member={member}
            onClose={onClose}
            makeAdminAction={makeAdminAction}
            removeAction={removeAction}
          />
        ) : null
      }
    />
  )
}

function AdminItems({
  fijoId,
  member,
  onClose,
  makeAdminAction,
  removeAction,
}: {
  fijoId: string
  member: FijoMember
  onClose: () => void
  makeAdminAction: MakeFijoAdminAction
  removeAction: RemoveFijoMemberAction
}) {
  const { error, pending, run } = useSheetAction()
  return (
    <>
      <div>
        {member.isAdmin ? null : (
          <button
            type="button"
            className="rs-menu-item"
            disabled={pending}
            onClick={() => run(() => makeAdminAction(fijoId, member.memberId), onClose)}
          >
            Hacer admin
          </button>
        )}
        <button
          type="button"
          className="rs-menu-item rs-menu-item--danger"
          disabled={pending}
          onClick={() => run(() => removeAction(fijoId, member.memberId), onClose)}
        >
          Sacar del grupo
        </button>
      </div>
      <p className="rs-hint">
        Si lo sacás, deja de ver la tabla y el historial. Entra de nuevo, con todo lo que jugó,
        cuando vuelve a tocar «Voy» en una fecha. Si ya está anotado en una, sigue anotado.
      </p>
      <SheetError error={error} />
    </>
  )
}
