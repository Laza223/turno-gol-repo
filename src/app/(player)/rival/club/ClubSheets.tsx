'use client'

import { WhatsappLogoIcon } from '@phosphor-icons/react/ssr'
import Link from 'next/link'
import { useEffect, useId, useState, type FormEvent } from 'react'
import {
  CLUB_VICE_FROM,
  clubDayMonth,
  clubShareHref,
  clubShareMessage,
} from '@/modules/rival/club-display'
import type { ClubMember, MyClub } from '@/modules/rival/club.types'
import {
  isValidInitials,
  normalizeClubName,
  normalizeInitials,
  suggestInitials,
} from '@/modules/rival/club-visual'
import type {
  CheckClubNameAction,
  LeaveClubAction,
  PauseClubInviteAction,
  RemoveClubMemberAction,
  RenameClubAction,
  RotateClubInviteAction,
  SetClubNumberAction,
  SetClubRoleAction,
} from '../club-actions'
import { SheetError, useSheetAction } from '../stadium/sheet-action'
import { PersonMenuSheet, type SafetyActions } from '../safety/PersonSheets'
import { StadiumSheet } from '../stadium/StadiumSheet'
import { Armband, ClubCrest, ClubKit } from './ClubArt'
import { NumberPicker } from './ClubPickers'

const NAME_MAX = 24
const FREE_RENAME_MS = 48 * 3_600_000

const closeOn = (onClose: () => void) => (open: boolean) => {
  if (!open) onClose()
}

export type ClubSettingsStep = 'main' | 'link' | 'name' | 'number' | 'leave'

/** Ajustes del club (maqueta 3I): lo del capitán arriba, mi número y salir para todos. */
export function ClubSettingsSheet({
  club,
  onClose,
  onStep,
}: {
  club: MyClub
  onClose: () => void
  onStep: (step: Exclude<ClubSettingsStep, 'main'>) => void
}) {
  const captain = club.myRole === 'captain'
  return (
    <StadiumSheet open onOpenChange={closeOn(onClose)} title="Ajustes del club">
      <div>
        {captain ? (
          <>
            <button type="button" className="rs-menu-item" onClick={() => onStep('name')}>
              Nombre <small>{nameNote(club)} ›</small>
            </button>
            <Link href="/rival/club/escudo" className="rs-menu-item">
              Escudo y camiseta{' '}
              <small>
                {club.visualChangeFrom ? `Desde el ${clubDayMonth(club.visualChangeFrom)}` : ''} ›
              </small>
            </Link>
            <button type="button" className="rs-menu-item" onClick={() => onStep('link')}>
              Link para fichar <small>{club.invite?.paused ? 'Pausado ›' : '›'}</small>
            </button>
          </>
        ) : null}
        <button type="button" className="rs-menu-item" onClick={() => onStep('number')}>
          Mi número <small>{club.myNumber} ›</small>
        </button>
        <button
          type="button"
          className="rs-menu-item rs-menu-item--danger"
          onClick={() => onStep('leave')}
        >
          Salir del club
        </button>
      </div>
      {captain ? null : (
        <p className="rs-hint">El nombre, el escudo y el link los maneja el capitán.</p>
      )}
    </StadiumSheet>
  )
}

/** Hasta cuándo se cambia el nombre libre, o desde cuándo se puede de nuevo. */
function freeRenameUntil(club: MyClub, now: Date): Date | null {
  if (club.state === 'forming' || !club.activatedAt) return null
  const until = new Date(club.activatedAt.getTime() + FREE_RENAME_MS)
  return until > now ? until : null
}

function nameNote(club: MyClub): string {
  return club.nameChangeFrom ? `Desde el ${clubDayMonth(club.nameChangeFrom)}` : ''
}

function nameRule(club: MyClub, now: Date): string {
  if (club.nameChangeFrom) {
    return `Lo podés volver a cambiar desde el ${clubDayMonth(club.nameChangeFrom)}.`
  }
  const until = freeRenameUntil(club, now)
  if (club.state === 'forming') {
    return 'Poné un nombre de equipo, no de una persona. Mientras el club está en formación lo cambiás cuando quieras; ya oficial, una vez cada 6 meses.'
  }
  if (until) {
    return `Poné un nombre de equipo, no de una persona. Lo podés cambiar libre hasta el ${clubDayMonth(until)}; después, una vez cada 6 meses.`
  }
  return 'Poné un nombre de equipo, no de una persona. Se cambia una vez cada 6 meses.'
}

/** "Está libre" mientras se escribe, con una pausa para no preguntar por cada letra. */
export function useNameCheck(
  name: string,
  clubId: string | null,
  original: string,
  checkAction: CheckClubNameAction,
): { tone: 'ok' | 'bad' | null; text: string | null } {
  const [state, setState] = useState<{ for: string; tone: 'ok' | 'bad'; text: string } | null>(null)
  const value = normalizeClubName(name)
  useEffect(() => {
    if (value.length < 3 || value === normalizeClubName(original)) return
    let live = true
    const t = setTimeout(() => {
      checkAction(value, clubId).then(
        (res) => {
          if (!live) return
          if (!res.success) setState({ for: value, tone: 'bad', text: res.error })
          else if (res.free) setState({ for: value, tone: 'ok', text: 'Está libre' })
          else
            setState({
              for: value,
              tone: 'bad',
              text: 'Ese nombre ya lo tiene otro club. Probá con otro.',
            })
        },
        () => undefined,
      )
    }, 450)
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [value, clubId, original, checkAction])
  if (!state || state.for !== value) return { tone: null, text: null }
  return { tone: state.tone, text: state.text }
}

/** El nombre del club y sus siglas, con el escudo que se va a ver (maqueta g2). */
export function ClubNameFields({
  name,
  initials,
  onName,
  onInitials,
  check,
  initialsTouched,
  onEnter,
}: {
  name: string
  initials: string
  onName: (v: string) => void
  /** `manual`: lo escribió la persona (deja de sugerirse desde el nombre). */
  onInitials: (v: string, manual: boolean) => void
  check: { tone: 'ok' | 'bad' | null; text: string | null }
  initialsTouched: boolean
  /** Enter en el nombre (el asistente avanza). */
  onEnter?: () => void
}) {
  const id = useId()
  return (
    <>
      <div className="rs-field">
        <div className="flex items-baseline justify-between">
          <label htmlFor={id}>Nombre del club</label>
          <span className="rs-label" aria-hidden="true">
            {name.length}/{NAME_MAX}
          </span>
        </div>
        <input
          id={id}
          className="rs-input"
          value={name}
          maxLength={NAME_MAX}
          autoComplete="off"
          autoCapitalize="words"
          placeholder="Deportivo Potrero"
          onChange={(e) => {
            onName(e.target.value)
            if (!initialsTouched) onInitials(suggestInitials(e.target.value), false)
          }}
          aria-describedby={`${id}-check`}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && onEnter) {
              e.preventDefault()
              onEnter()
            }
          }}
        />
        <p
          id={`${id}-check`}
          aria-live="polite"
          className={check.tone === 'bad' ? 'rs-error' : 'rc-ok'}
          style={{ minHeight: '1.4em' }}
        >
          {check.text}
        </p>
      </div>
      <div className="rs-field">
        <label htmlFor={`${id}-ini`}>Siglas del escudo</label>
        <input
          id={`${id}-ini`}
          className="rs-input"
          style={{ maxWidth: 140 }}
          value={initials}
          maxLength={3}
          autoComplete="off"
          autoCapitalize="characters"
          onChange={(e) => onInitials(normalizeInitials(e.target.value), true)}
          aria-describedby={`${id}-ini-hint`}
        />
        <p id={`${id}-ini-hint`} className="rs-label">
          2 o 3 letras o números
        </p>
      </div>
    </>
  )
}

/** Cambiar el nombre (solo el capitán). */
export function ClubNameSheet({
  club,
  now,
  onBack,
  onClose,
  renameAction,
  checkAction,
}: {
  club: MyClub
  now: Date
  onBack: () => void
  onClose: () => void
  renameAction: RenameClubAction
  checkAction: CheckClubNameAction
}) {
  const [name, setName] = useState(club.name)
  const [initials, setInitials] = useState(club.look.initials)
  const [touched, setTouched] = useState(true)
  const check = useNameCheck(name, club.id, club.name, checkAction)
  const { error, pending, run } = useSheetAction()
  const locked = club.nameChangeFrom !== null
  const value = normalizeClubName(name)
  const unchanged = value === club.name && initials === club.look.initials
  const invalid = value.length < 3 || !isValidInitials(initials) || check.tone === 'bad'

  function save(e: FormEvent) {
    e.preventDefault()
    run(() => renameAction(club.id, value, initials), onClose)
  }

  return (
    <StadiumSheet open onOpenChange={closeOn(onClose)} title="Nombre del club">
      <form onSubmit={save} className="rs-stack" noValidate>
        <div className="rc-prev">
          <ClubCrest look={{ ...club.look, initials }} size={64} />
          <span>
            <b>{value || club.name}</b>
            <small>Así se va a ver</small>
          </span>
        </div>
        {locked ? null : (
          <ClubNameFields
            name={name}
            initials={initials}
            onName={setName}
            onInitials={(v, manual) => {
              if (manual) setTouched(true)
              setInitials(v)
            }}
            check={check}
            initialsTouched={touched}
          />
        )}
        <p className="rs-hint">{nameRule(club, now)}</p>
        <SheetError error={error} />
        {locked ? null : (
          <button
            type="submit"
            className="rs-cta"
            disabled={pending || unchanged || invalid}
            aria-busy={pending}
          >
            {pending ? 'Guardando…' : 'Guardar'}
          </button>
        )}
        <button type="button" className="rs-ghost" onClick={onBack}>
          Volver
        </button>
      </form>
    </StadiumSheet>
  )
}

/** El link para fichar (maqueta g1): WhatsApp, copiar, pausar y generar uno nuevo. */
export function ClubLinkSheet({
  club,
  url,
  onBack,
  onClose,
  rotateAction,
  pauseAction,
}: {
  club: MyClub
  url: string
  onBack: () => void
  onClose: () => void
  rotateAction: RotateClubInviteAction
  pauseAction: PauseClubInviteAction
}) {
  const [link, setLink] = useState(url)
  const [paused, setPaused] = useState(club.invite?.paused ?? false)
  const [note, setNote] = useState<string | null>(null)
  const [confirmRotate, setConfirmRotate] = useState(false)
  const { error, pending, run } = useSheetAction()

  async function copy() {
    try {
      await navigator.clipboard.writeText(link)
      setNote('Link copiado.')
    } catch {
      setNote('No pudimos copiarlo. Mantené apretado el link de arriba.')
    }
  }

  return (
    <StadiumSheet open onOpenChange={closeOn(onClose)} title="Link para fichar">
      <div className="rs-stack">
        <div className="rc-wa" aria-label="Así le llega al grupo">
          <small>Así le llega al grupo</small>
          <div className="rc-wa-bubble">
            <div className="rc-wa-card">
              <span>
                <b>Fichá en un club de RIVAL</b>
                <small>turnogol.app</small>
              </span>
            </div>
            {clubShareMessage(club.name, '')}
            <u>{link}</u>
          </div>
        </div>
        {paused ? (
          <p className="rs-hint">El link está pausado. Nadie puede fichar hasta que lo actives.</p>
        ) : (
          <>
            <a
              href={clubShareHref(club.name, link)}
              target="_blank"
              rel="noopener noreferrer"
              className="rs-cta"
            >
              <WhatsappLogoIcon className="size-6" aria-hidden="true" />
              Pasar por WhatsApp
            </a>
            <button type="button" className="rs-ghost" onClick={copy}>
              Copiar link
            </button>
          </>
        )}
        <p aria-live="polite" className="rc-ok" style={note ? undefined : { margin: 0 }}>
          {note}
        </p>
        <div>
          <button
            type="button"
            role="switch"
            aria-checked={paused}
            className="rs-menu-item"
            disabled={pending}
            onClick={() =>
              run(
                () => pauseAction(club.id, !paused),
                () => {
                  setPaused(!paused)
                  setNote(null)
                },
              )
            }
          >
            <span>
              Pausar el link
              <small className="block">Nadie puede fichar mientras esté pausado</small>
            </span>
            <span className="rc-toggle" aria-hidden="true" />
          </button>
          {confirmRotate ? (
            <div className="rs-stack" style={{ marginTop: 8 }}>
              <p className="rs-hint">
                El link de ahora deja de andar, también donde ya lo pasaste. ¿Generás uno nuevo?
              </p>
              <button
                type="button"
                className="rs-ghost rs-ghost--danger"
                disabled={pending}
                aria-busy={pending}
                onClick={() =>
                  run(
                    () => rotateAction(club.id),
                    (res) => {
                      setLink(url.replace(/[A-Z2-9]{32}$/, res.token))
                      setPaused(false)
                      setConfirmRotate(false)
                      setNote('Listo. El link anterior ya no anda.')
                    },
                  )
                }
              >
                {pending ? 'Generando…' : 'Sí, generar uno nuevo'}
              </button>
              <button type="button" className="rs-ghost" onClick={() => setConfirmRotate(false)}>
                No, dejar el de ahora
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="rs-menu-item"
              disabled={pending}
              onClick={() => {
                setNote(null)
                setConfirmRotate(true)
              }}
            >
              <span>
                Generar un link nuevo
                <small className="block">El de ahora deja de andar</small>
              </span>
              <span aria-hidden="true">›</span>
            </button>
          )}
        </div>
        <SheetError error={error} />
        <button type="button" className="rs-ghost" onClick={onBack}>
          Volver
        </button>
      </div>
    </StadiumSheet>
  )
}

/** Cambiar mi número (maqueta g3). */
export function ClubNumberSheet({
  club,
  roster,
  nickname,
  onBack,
  onClose,
  setNumberAction,
}: {
  club: MyClub
  roster: ClubMember[]
  nickname: string
  onBack: () => void
  onClose: () => void
  setNumberAction: SetClubNumberAction
}) {
  const [n, setN] = useState<number | null>(club.myNumber)
  const taken = roster.filter((m) => !m.isMe).map((m) => m.number)
  const { error, pending, run } = useSheetAction()
  return (
    <StadiumSheet open onOpenChange={closeOn(onClose)} title="Tu número">
      <div className="rs-stack">
        <div className="flex items-center gap-4">
          <ClubKit look={club.look} number={n} nickname={nickname} size={110} />
          <p className="rs-hint">Elegí uno libre. Los tachados ya los tiene alguien.</p>
        </div>
        <NumberPicker value={n} onChange={setN} taken={taken} label="Número" />
        <SheetError error={error} />
        <button
          type="button"
          className="rs-cta"
          disabled={pending || n === null || n === club.myNumber}
          aria-busy={pending}
          onClick={() => n !== null && run(() => setNumberAction(club.id, n), onClose)}
        >
          {pending ? 'Guardando…' : n === null ? 'Elegí un número' : `Cambiar al ${n}`}
        </button>
        <button type="button" className="rs-ghost" onClick={onBack}>
          Volver
        </button>
      </div>
    </StadiumSheet>
  )
}

/** Lo que pasa al salir: espera para fichar, espera para fundar o el club que se cierra. */
function leaveClubText(club: MyClub, iAmFounder: boolean, alone: boolean): string {
  const parts: string[] = []
  if (alone) {
    parts.push(
      club.state === 'official'
        ? 'Sos el único. El club se cierra y el nombre queda guardado 90 días.'
        : 'Sos el único. El club se cierra y el nombre queda libre.',
    )
  }
  if (club.state === 'official') parts.push('Para fichar en otro club vas a esperar 7 días.')
  if (iAmFounder && alone) parts.push('Para fundar uno nuevo vas a esperar 30 días.')
  else if (iAmFounder) parts.push('Para fundar uno nuevo, 30 días.')
  return parts.join(' ') || 'Podés fichar en otro club cuando quieras.'
}

/** Salir del club (maqueta 3K). El capitán elige quién queda. */
export function ClubLeaveSheet({
  club,
  roster,
  onBack,
  onClose,
  leaveAction,
}: {
  club: MyClub
  roster: ClubMember[]
  onBack: () => void
  onClose: () => void
  leaveAction: LeaveClubAction
}) {
  const others = roster.filter((m) => !m.isMe)
  const me = roster.find((m) => m.isMe)
  const captain = club.myRole === 'captain'
  const [successor, setSuccessor] = useState<string | null>(
    () => (others.find((m) => m.role === 'vice') ?? others[0])?.memberId ?? null,
  )
  const { error, pending, run } = useSheetAction()
  const id = useId()
  return (
    <StadiumSheet
      open
      onOpenChange={closeOn(onClose)}
      title="¿Salir del club?"
      description={leaveClubText(club, me?.isFounder ?? false, others.length === 0)}
    >
      <div className="rs-stack">
        {captain && others.length > 0 ? (
          <fieldset>
            <legend className="rs-label" id={id}>
              ¿Quién queda de capitán?
            </legend>
            <div className="rs-stack" style={{ gap: 8, marginTop: 8 }}>
              {others.map((m) => (
                <label key={m.memberId} className="rs-option">
                  <input
                    type="radio"
                    name={id}
                    checked={successor === m.memberId}
                    onChange={() => setSuccessor(m.memberId)}
                  />
                  <b>
                    {m.number} · {m.nickname}
                  </b>
                  {m.role === 'vice' ? <small>Subcapitán</small> : null}
                </label>
              ))}
            </div>
          </fieldset>
        ) : null}
        <SheetError error={error} />
        <button
          type="button"
          className="rs-ghost rs-ghost--danger"
          disabled={pending}
          aria-busy={pending}
          onClick={() => run(() => leaveAction(club.id, captain ? successor : null), onClose)}
        >
          {pending ? 'Saliendo…' : 'Sí, salir'}
        </button>
        <button type="button" className="rs-ghost" onClick={onBack}>
          Volver
        </button>
      </div>
    </StadiumSheet>
  )
}

type MemberStep = 'menu' | 'remove' | 'captain'

/**
 * El menú de alguien del plantel (3J): bloquear y denunciar para cualquiera, y para el capitán la
 * subcapitanía y sus dos confirmaciones (g4 y g5).
 */
export function ClubMemberSheet({
  club,
  member,
  me,
  onClose,
  setRoleAction,
  removeAction,
  safety,
}: {
  club: MyClub
  member: ClubMember
  me: ClubMember | null
  onClose: () => void
  setRoleAction: SetClubRoleAction
  removeAction: RemoveClubMemberAction
  safety?: SafetyActions | undefined
}) {
  const [step, setStep] = useState<MemberStep>('menu')
  const { error, pending, run, clear } = useSheetAction()
  const canVice = club.members >= CLUB_VICE_FROM
  const go = (s: MemberStep) => {
    clear()
    setStep(s)
  }
  const title =
    step === 'remove'
      ? `¿Sacar a ${member.nickname} del club?`
      : `¿Le pasás la capitanía a ${member.nickname}?`

  if (step === 'menu') {
    return (
      <PersonMenuSheet
        person={{ kind: 'club_member', ref: member.memberId, code: null }}
        name={member.nickname}
        safety={safety}
        onClose={onClose}
        extra={
          club.myRole === 'captain' ? (
            <>
              <div>
                {member.role === 'vice' ? (
                  <button
                    type="button"
                    className="rs-menu-item"
                    disabled={pending}
                    onClick={() =>
                      run(() => setRoleAction(club.id, member.memberId, 'player'), onClose)
                    }
                  >
                    Sacarle la subcapitanía
                  </button>
                ) : canVice ? (
                  <button
                    type="button"
                    className="rs-menu-item"
                    disabled={pending}
                    onClick={() =>
                      run(() => setRoleAction(club.id, member.memberId, 'vice'), onClose)
                    }
                  >
                    Hacer subcapitán
                  </button>
                ) : null}
                <button type="button" className="rs-menu-item" onClick={() => go('captain')}>
                  Pasarle la capitanía
                </button>
                <button
                  type="button"
                  className="rs-menu-item rs-menu-item--danger"
                  onClick={() => go('remove')}
                >
                  Sacar del club
                </button>
              </div>
              {canVice ? null : (
                <p className="rs-hint">
                  Con {CLUB_VICE_FROM} jugadores o más, el club tiene subcapitán.
                </p>
              )}
              <SheetError error={error} />
            </>
          ) : null
        }
      />
    )
  }

  return (
    <StadiumSheet open onOpenChange={closeOn(onClose)} title={title} titleHidden>
      {step === 'remove' ? (
        <div className="rs-stack rc-center">
          <div className="rc-tokens">
            <div className="rc-tok" data-tone="red">
              <span>{member.number}</span>
              <b>{member.nickname}</b>
            </div>
          </div>
          <p className="rc-mega rc-mega--s" aria-hidden="true">
            ¿Sacar a {member.nickname} del club?
          </p>
          <p className="rc-lead">
            {club.state === 'official'
              ? 'Va a esperar 7 días para fichar en otro club. Lo que ya jugó le queda.'
              : 'Puede volver a fichar cuando quiera. Lo que ya jugó le queda.'}
          </p>
          <SheetError error={error} />
          <button
            type="button"
            className="rs-ghost rs-ghost--danger"
            disabled={pending}
            aria-busy={pending}
            onClick={() => run(() => removeAction(club.id, member.memberId), onClose)}
          >
            {pending ? 'Sacando…' : 'Sí, sacar del club'}
          </button>
          <button type="button" className="rs-ghost" onClick={() => go('menu')}>
            Volver
          </button>
        </div>
      ) : null}

      {step === 'captain' ? (
        <div className="rs-stack rc-center">
          <div className="rc-tokens">
            <div className="rc-tok" data-tone="from">
              <span>{me?.number ?? club.myNumber}</span>
              <b>Vos</b>
            </div>
            <span className="rc-arrow" aria-hidden="true" style={{ marginTop: 0 }}>
              →
            </span>
            <div className="rc-tok" data-tone="to">
              <span>{member.number}</span>
              <Armband />
              <b>{member.nickname}</b>
            </div>
          </div>
          <p className="rc-mega rc-mega--s" aria-hidden="true">
            ¿Le pasás la capitanía a {member.nickname}?
          </p>
          <p className="rc-lead">
            {member.nickname} va a manejar el nombre, el escudo, el link y el plantel. Vos seguís en
            el club como jugador.
          </p>
          <SheetError error={error} />
          <button
            type="button"
            className="rs-cta"
            disabled={pending}
            aria-busy={pending}
            onClick={() => run(() => setRoleAction(club.id, member.memberId, 'captain'), onClose)}
          >
            {pending ? 'Pasando…' : 'Sí, pasarla'}
          </button>
          <button type="button" className="rs-ghost" onClick={() => go('menu')}>
            Volver
          </button>
        </div>
      ) : null}
    </StadiumSheet>
  )
}
