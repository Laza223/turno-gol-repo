'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { startTransition, useEffect, useRef, useState, type ReactNode } from 'react'
import { RIVAL_OFFLINE_MESSAGE } from '@/modules/rival/rival-copy'
import type {
  NameRef,
  PersonInfo,
  PersonRef,
  PersonReportReason,
} from '@/modules/rival/safety.types'
import type {
  BlockPersonAction,
  PersonInfoAction,
  ReportPersonAction,
  UnblockPersonAction,
} from '../safety-actions'
import { SheetError, useSheetAction } from '../stadium/sheet-action'
import { StadiumSheet } from '../stadium/StadiumSheet'

/** Las actions de bloquear y denunciar, juntas: viajan por prop desde la página. */
export type SafetyActions = {
  info: PersonInfoAction
  block: BlockPersonAction
  unblock: UnblockPersonAction
  report: ReportPersonAction
}

const REASONS: { value: PersonReportReason; label: string }[] = [
  { value: 'aggression', label: 'Me agredió o me amenazó' },
  { value: 'no_show_search', label: 'Entró por un aviso y no vino' },
  { value: 'offensive_name', label: 'Su apodo o su foto ofende' },
  { value: 'whatsapp_spam', label: 'Me molesta por WhatsApp' },
  { value: 'underage_suspected', label: 'Parece menor de 18' },
]

/** Los tres puntos de una persona. */
export function DotsButton({ name, onClick }: { name: string; onClick: () => void }) {
  return (
    <button
      type="button"
      className="rs-icon-btn shrink-0"
      aria-label={`Opciones de ${name}`}
      onClick={onClick}
    >
      <span aria-hidden="true">···</span>
    </button>
  )
}

type Step = 'menu' | 'report' | 'block' | 'sent' | 'blocked'

/**
 * Cada paso monta su propia hoja, y la última no sabe qué botón abrió la primera: al cerrar todo,
 * el foco quedaba en `<body>`. Se guarda ese botón al abrir y se vuelve a él.
 */
export function useReturnFocus() {
  const [origin] = useState(() => (typeof document === 'undefined' ? null : document.activeElement))
  const timer = useRef(0)
  useEffect(() => {
    window.clearTimeout(timer.current)
    return () => {
      timer.current = window.setTimeout(() => {
        const lost = document.activeElement === document.body
        if (lost && origin instanceof HTMLElement && origin.isConnected) origin.focus()
      }, 0)
    }
  }, [origin])
}

/** Lo que la base sabe de la persona señalada: su apodo y si ya está bloqueada. */
function usePersonInfo(person: PersonRef, load: SafetyActions['info'] | undefined) {
  const [info, setInfo] = useState<PersonInfo | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)

  useEffect(() => {
    if (!load) return
    let alive = true
    load(person)
      .then((res) => {
        if (!alive) return
        if (res.success) setInfo(res.info)
        else setLoadError(res.error)
      })
      .catch(() => {
        if (alive) setLoadError(RIVAL_OFFLINE_MESSAGE)
      })
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- la hoja se monta por persona
  }, [])

  return { info, loadError }
}

/** Denunciar, bloquear o desbloquear y, si hay, denunciar un nombre. */
function SafetyItems({
  info,
  unblock,
  nameOption,
  onStep,
  onNaming,
  onClose,
}: {
  info: PersonInfo | null
  unblock: UnblockPersonAction
  nameOption: NameOption | undefined
  onStep: (step: 'report' | 'block') => void
  onNaming: () => void
  onClose: () => void
}) {
  return (
    <div>
      <button
        type="button"
        className="rs-menu-item"
        disabled={!info}
        onClick={() => onStep('report')}
      >
        Denunciar
      </button>
      {info?.blockId ? (
        <UnblockItem blockId={info.blockId} action={unblock} onDone={onClose} />
      ) : (
        <button
          type="button"
          className="rs-menu-item"
          disabled={!info}
          onClick={() => onStep('block')}
        >
          Bloquear
        </button>
      )}
      {nameOption ? (
        <button type="button" className="rs-menu-item" onClick={onNaming}>
          {nameOption.label}
        </button>
      ) : null}
    </div>
  )
}

/**
 * El menú de una persona (maquetas 2A a 2D). `safety` sin definir = solo `extra` (las opciones de
 * quien administra el grupo o el club). A quién se señala lo resuelve la base a partir de `person`.
 */
export function PersonMenuSheet({
  person,
  name,
  safety,
  extra,
  nameOption,
  onClose,
}: {
  person: PersonRef
  /** Si la pantalla no lo sabe (quien publicó un aviso), sale de la base. */
  name?: string
  safety?: SafetyActions | undefined
  extra?: ReactNode
  /** Además de la persona, un nombre para denunciar (el del club que se postuló). */
  nameOption?: NameOption
  onClose: () => void
}) {
  useReturnFocus()
  const [step, setStep] = useState<Step>('menu')
  const [naming, setNaming] = useState(false)
  const [alsoBlocked, setAlsoBlocked] = useState(false)
  const { info, loadError } = usePersonInfo(person, safety?.info)

  const who = name ?? info?.nickname ?? ''
  const close = (o: boolean) => {
    if (!o) onClose()
  }

  if (naming && safety && nameOption) {
    return <NameReportSheet options={[nameOption]} safety={safety} onClose={onClose} />
  }
  if (safety && info && step === 'report') {
    return (
      <ReportStep
        person={person}
        name={who}
        info={info}
        action={safety.report}
        onSent={(blocked) => {
          setAlsoBlocked(blocked)
          setStep('sent')
        }}
        onClose={onClose}
      />
    )
  }
  if (step === 'sent') return <SentSheet blocked={alsoBlocked} onClose={onClose} />
  if (step === 'blocked') return <BlockedSheet name={who} onClose={onClose} />
  if (safety && step === 'block') {
    return (
      <BlockStep
        person={person}
        name={who}
        action={safety.block}
        onBack={() => setStep('menu')}
        onBlocked={() => setStep('blocked')}
        onClose={onClose}
      />
    )
  }

  return (
    <StadiumSheet open onOpenChange={close} title={who || 'Opciones'}>
      <div className="rs-stack">
        {/* Primero lo del grupo o del club: es a lo que se entra casi siempre. */}
        {extra}
        {safety ? (
          <SafetyItems
            info={info}
            unblock={safety.unblock}
            nameOption={nameOption}
            onStep={setStep}
            onNaming={() => setNaming(true)}
            onClose={onClose}
          />
        ) : null}
        <SheetError error={loadError} />
      </div>
    </StadiumSheet>
  )
}

function UnblockItem({
  blockId,
  action,
  onDone,
}: {
  blockId: string
  action: UnblockPersonAction
  onDone: () => void
}) {
  const router = useRouter()
  const act = useSheetAction()
  return (
    <>
      <button
        type="button"
        className="rs-menu-item"
        disabled={act.pending}
        aria-busy={act.pending}
        onClick={() =>
          act.run(
            () => action(blockId),
            () => {
              onDone()
              router.refresh()
            },
          )
        }
      >
        {act.pending ? 'Desbloqueando…' : 'Desbloquear'}
      </button>
      <SheetError error={act.error} />
    </>
  )
}

function ReportStep({
  person,
  name,
  info,
  action,
  onSent,
  onClose,
}: {
  person: PersonRef
  name: string
  info: PersonInfo
  action: ReportPersonAction
  /** `true` si además quedó bloqueado. */
  onSent: (blocked: boolean) => void
  onClose: () => void
}) {
  const router = useRouter()
  const send = useSheetAction()
  const [reason, setReason] = useState<PersonReportReason | null>(null)
  const [alsoBlock, setAlsoBlock] = useState(true)
  const reasons = REASONS.filter((r) => r.value !== 'no_show_search' || info.canReportNoShow)

  function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!reason) return
    const block = alsoBlock && !info.blockId
    send.run(
      () => action({ target: person, reason, alsoBlock: block }),
      () => {
        startTransition(() => onSent(block))
        router.refresh()
      },
    )
  }

  return (
    <StadiumSheet
      open
      onOpenChange={(o) => {
        if (!o) onClose()
      }}
      title={`Denunciar a ${name}`}
      description="La revisa TurnoGol. No le decimos quién la hizo."
    >
      <form onSubmit={submit} className="rs-stack">
        <fieldset>
          <legend className="sr-only">Motivo</legend>
          {reasons.map((r) => (
            <label key={r.value} className="rs-court-opt">
              <input
                type="radio"
                name="reason"
                value={r.value}
                checked={reason === r.value}
                onChange={() => setReason(r.value)}
              />
              <span className="rs-radio" aria-hidden="true" />
              <b>{r.label}</b>
            </label>
          ))}
        </fieldset>
        {info.blockId ? null : (
          <label className="rs-switch">
            <span>
              <b>Bloquear también</b>
              <small>No se cruzan más en los avisos</small>
            </span>
            <input
              type="checkbox"
              role="switch"
              checked={alsoBlock}
              onChange={(e) => setAlsoBlock(e.target.checked)}
            />
          </label>
        )}
        <SheetError error={send.error} />
        <button
          type="submit"
          className="rs-cta"
          disabled={!reason || send.pending}
          aria-busy={send.pending}
        >
          {send.pending ? 'Enviando…' : 'Enviar denuncia'}
        </button>
      </form>
    </StadiumSheet>
  )
}

/** Bloqueado: sin esto la hoja se cerraba y la pantalla quedaba igual. */
function BlockedSheet({ name, onClose }: { name: string; onClose: () => void }) {
  return (
    <StadiumSheet
      open
      onOpenChange={(o) => {
        if (!o) onClose()
      }}
      title={`Listo, bloqueaste a ${name}`}
      description="No le avisamos. Si te arrepentís, lo desbloqueás desde tu lista."
    >
      <div className="rs-stack">
        <button type="button" className="rs-cta" onClick={onClose}>
          Listo
        </button>
        {/* Con link propio: quien no está en la lista no tiene la pestaña Perfil. */}
        <Link href="/rival/perfil/bloqueados" className="rs-ghost text-center">
          Ver a quién bloqueaste
        </Link>
      </div>
    </StadiumSheet>
  )
}

function SentSheet({ blocked = false, onClose }: { blocked?: boolean; onClose: () => void }) {
  return (
    <StadiumSheet
      open
      onOpenChange={(o) => {
        if (!o) onClose()
      }}
      title="Recibimos tu denuncia"
      description={`${blocked ? 'También quedó bloqueado. ' : ''}La revisa TurnoGol. No le decimos quién la hizo.`}
    >
      <div className="rs-stack">
        <p className="rs-hint">Si estás en peligro, llamá al 911.</p>
        <button type="button" className="rs-cta" onClick={onClose}>
          Listo
        </button>
      </div>
    </StadiumSheet>
  )
}

function BlockStep({
  person,
  name,
  action,
  onBack,
  onBlocked,
  onClose,
}: {
  person: PersonRef
  name: string
  action: BlockPersonAction
  onBack: () => void
  onBlocked: () => void
  onClose: () => void
}) {
  const router = useRouter()
  const act = useSheetAction()
  return (
    <StadiumSheet
      open
      onOpenChange={(o) => {
        if (!o) onClose()
      }}
      title={`¿Bloquear a ${name}?`}
      description="No ves sus avisos, no ve los tuyos y no se pueden postular uno al otro. No le avisamos."
    >
      <div className="rs-stack">
        <p className="rs-hint">
          Si ya comparten un partido, un grupo o un club, los dos siguen ahí. En WhatsApp hay que
          bloquear aparte.
        </p>
        <SheetError error={act.error} />
        <button
          type="button"
          className="rs-ghost rs-ghost--danger"
          disabled={act.pending}
          aria-busy={act.pending}
          onClick={() =>
            act.run(
              () => action(person),
              () => {
                startTransition(onBlocked)
                router.refresh()
              },
            )
          }
        >
          {act.pending ? 'Bloqueando…' : 'Bloquear'}
        </button>
        <button type="button" className="rs-ghost" onClick={onBack}>
          Volver
        </button>
      </div>
    </StadiumSheet>
  )
}

/** Un nombre que se puede denunciar: el de un invitado, un Fijo o un club. */
export type NameOption = {
  /** El texto del botón. */
  label: string
  /** El nombre tal como se ve. */
  name: string
  target: NameRef
}

/** Solo "el nombre ofende". Con varias opciones, primero se elige cuál. */
export function NameReportSheet({
  options,
  safety,
  onClose,
}: {
  options: NameOption[]
  safety: SafetyActions
  onClose: () => void
}) {
  useReturnFocus()
  const router = useRouter()
  const send = useSheetAction()
  const [picked, setPicked] = useState<NameOption | null>(options.length === 1 ? options[0]! : null)
  const [sent, setSent] = useState(false)
  const close = (o: boolean) => {
    if (!o) onClose()
  }

  if (sent) return <SentSheet onClose={onClose} />

  if (!picked) {
    return (
      <StadiumSheet open onOpenChange={close} title="Denunciar un nombre">
        <div className="rs-stack">
          <div>
            {options.map((o) => (
              <button
                key={o.label}
                type="button"
                className="rs-menu-item"
                onClick={() => setPicked(o)}
              >
                {o.name}
              </button>
            ))}
          </div>
        </div>
      </StadiumSheet>
    )
  }

  return (
    <StadiumSheet
      open
      onOpenChange={close}
      title="¿El nombre ofende?"
      description={`Vas a denunciar el nombre «${picked.name}». La denuncia la revisa TurnoGol y no le decimos a nadie quién la hizo.`}
    >
      <div className="rs-stack">
        <SheetError error={send.error} />
        <button
          type="button"
          className="rs-cta"
          disabled={send.pending}
          aria-busy={send.pending}
          onClick={() =>
            send.run(
              () =>
                safety.report({
                  target: picked.target,
                  reason: 'offensive_name',
                  alsoBlock: false,
                }),
              () => {
                startTransition(() => setSent(true))
                router.refresh()
              },
            )
          }
        >
          {send.pending ? 'Enviando…' : 'Enviar denuncia'}
        </button>
        <button type="button" className="rs-ghost" onClick={onClose}>
          Volver
        </button>
      </div>
    </StadiumSheet>
  )
}
