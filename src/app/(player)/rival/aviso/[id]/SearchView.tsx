'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState, type ReactNode } from 'react'
import { matchdayDayTime, matchdayHeadline } from '@/modules/rival/matchday-display'
import { RIVAL_REPORT_REASONS, type RivalReportReason } from '@/modules/rival/rival.schema'
import { searchDayLabel, searchTitle } from '@/modules/rival/search-display'
import type { SearchPublic, SearchRole } from '@/modules/rival/search.types'
import { ClubCrest } from '../../club/ClubArt'
import { PersonMenuSheet, type SafetyActions } from '../../safety/PersonSheets'
import type {
  AcceptCardAndApplyAction,
  ApplyToSearchAction,
  ReportSearchAction,
  WithdrawApplicationAction,
} from '../../search-actions'
import { NicknameSheet } from '../../stadium/NicknameSheet'
import { BackLink } from '../../stadium/BackLink'
import { RivalLogo } from '../../stadium/RivalLogo'
import { SheetError, useSheetAction } from '../../stadium/sheet-action'
import { StadiumSheet } from '../../stadium/StadiumSheet'

const REPORT_LABELS: Record<RivalReportReason, string> = {
  not_exists: 'El partido no existe',
  spam: 'Es spam o publicidad',
  offensive: 'Nombre ofensivo',
  minor: 'Parece menor de 18',
}

type SearchViewActions = {
  applyAction: ApplyToSearchAction
  acceptCardAndApplyAction: AcceptCardAndApplyAction
  withdrawAction: WithdrawApplicationAction
  reportAction: ReportSearchAction
}

type Props = {
  id: string
  search: SearchPublic
  signedIn: boolean
  now: Date
  /** Solo con la postulación aceptada y antes de la hora. */
  whatsappHref: string | null
  nickname: string
  /** En la lista: puede ver todos los avisos. */
  canBrowse: boolean
  /** Sin sesión: el botón que abre el ingreso. */
  gates: ReactNode | null
  actions: SearchViewActions
  /** Bloquear y denunciar a quien publicó: solo para quien fue aceptado. */
  safety?: SafetyActions | undefined
}

type State = 'manage' | 'accepted' | 'over' | 'pending' | 'gone' | 'open'

function stateOf(s: SearchPublic, hasContact: boolean): State {
  if (s.canManage) return 'manage'
  // Sin WhatsApp para mostrar, el partido ya empezó, se canceló o perdió el turno.
  if (s.myStatus === 'accepted' && s.amIn) return hasContact ? 'accepted' : 'over'
  if (s.myStatus === 'pending' && s.isOpen) return 'pending'
  // El descartado, el que llegó tarde y un aviso cerrado dicen lo mismo.
  if (s.myStatus === 'rejected' || !s.isOpen) return 'gone'
  return 'open'
}

/** El aviso (maquetas 4F a 4J). Nunca muestra quiénes juegan. */
export function SearchView(props: Props) {
  const state = stateOf(props.search, props.whatsappHref !== null)

  return (
    <main className="rs-screen pb-40">
      <header className="rs-top">
        <div className="flex items-center gap-2">
          <BackLink />
          <RivalLogo />
        </div>
      </header>
      {state === 'over' || state === 'gone' ? (
        <ClosedSearch {...props} state={state} />
      ) : (
        <LiveSearch {...props} state={state} />
      )}
      {props.safety && props.search.myStatus === 'accepted' ? (
        <PublisherOptions id={props.id} safety={props.safety} />
      ) : null}
    </main>
  )
}

/** Quien fue aceptado puede denunciar o bloquear a quien publicó (no ve a nadie más). */
function PublisherOptions({ id, safety }: { id: string; safety: SafetyActions }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <p className="mt-4 text-center">
        <button type="button" className="rs-link rs-link--quiet" onClick={() => setOpen(true)}>
          Denunciar o bloquear a quien publicó
        </button>
      </p>
      {open ? (
        <PersonMenuSheet
          person={{ kind: 'publisher', ref: id, code: null }}
          safety={safety}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  )
}

const whereOf = (s: SearchPublic) =>
  `${matchdayDayTime(s.startsAt)} · ${s.tenantName} · Fútbol ${s.format}`

/** Con el "Hoy" o "Mañana" de la lista, para no hacer la cuenta. */
const whenOf = (s: SearchPublic, now: Date) => {
  const label = searchDayLabel(s.startsAt, now)
  return label === 'Hoy' || label === 'Mañana' ? `${label} · ${whereOf(s)}` : whereOf(s)
}

function ClosedSearch({ state, search, canBrowse, now }: Props & { state: 'over' | 'gone' }) {
  if (state === 'over') {
    // Antes de la hora el partido sigue: lo único que dejó de verse es el WhatsApp.
    const started = search.startsAt.getTime() <= now.getTime()
    return (
      <div className="rs-empty">
        <h1 className="rs-h1">{started ? 'Este aviso ya cerró' : 'El WhatsApp ya no se ve'}</h1>
        <p>{whereOf(search)}</p>
        <p>
          {started ? 'El WhatsApp ya no se ve. ' : null}
          Mirá el partido para saber cómo quedó.
        </p>
        {search.code ? (
          <Link href={`/rival/p/${search.code}`} className="rs-cta">
            Ver partido
          </Link>
        ) : null}
      </div>
    )
  }
  return (
    <div className="rs-empty">
      <h1 className="rs-h1">Ese lugar ya no está</h1>
      <p>{whereOf(search)}</p>
      <div className="grid gap-2">
        <BrowseLink canBrowse={canBrowse} className="rs-cta" />
      </div>
    </div>
  )
}

/** La salida del aviso: la lista que le toca a cada uno. */
function BrowseLink({ canBrowse, className }: { canBrowse: boolean; className: string }) {
  return (
    <Link href={canBrowse ? '/rival/avisos' : '/rival'} className={className}>
      {canBrowse ? 'Ver otros avisos' : 'Ver partidos abiertos'}
    </Link>
  )
}

type LiveState = Exclude<State, 'over' | 'gone'>

function headlineOf(state: LiveState, search: SearchPublic, now: Date): string {
  if (state === 'accepted') return 'Estás adentro'
  return search.rival ? matchdayHeadline(search.startsAt, now) : searchTitle(search)
}

function LiveSearch(props: Props & { state: LiveState }) {
  const { state, search, now } = props
  return (
    <>
      <div className="rs-badges">
        <span className="rs-badge">{search.rival ? 'Buscan rival' : 'Se busca'}</span>
        {state !== 'manage' || search.isOpen ? (
          <span className="rs-state">
            <span className="rs-dot" aria-hidden="true" />
            Turno reservado
          </span>
        ) : null}
      </div>
      <h1 className="rs-h1">{headlineOf(state, search, now)}</h1>
      <p className="rs-when">{search.rival ? whereOf(search) : whenOf(search, now)}</p>
      {search.club ? (
        <div className="rs-search-club">
          <ClubCrest look={search.club.look} size={64} />
          <b>{search.club.name}</b>
        </div>
      ) : null}
      <Body {...props} />
    </>
  )
}

function Body(props: Props & { state: State }) {
  const { state, search, id } = props
  const router = useRouter()
  const act = useSheetAction()

  if (state === 'manage') {
    return (
      <>
        <p className="rs-note text-left">
          Este es el aviso de tu partido. Los postulados se ven en el partido.
        </p>
        {search.code ? (
          <Link href={`/rival/p/${search.code}`} className="rs-cta mt-4 w-full">
            Ver partido
          </Link>
        ) : null}
      </>
    )
  }

  if (state === 'accepted') {
    return (
      <>
        <p className="rs-note text-left">
          {search.rival
            ? 'Tu club juega este partido. Escribile a quien lo armó para coordinar.'
            : `Vas de ${search.myRole === 'goalkeeper' ? 'arquero' : 'jugador'}. Escribile a quien armó el partido para avisarle que llegás.`}
        </p>
        <div className="mt-4 grid gap-2.5">
          <a
            className="rs-cta rs-cta--wa"
            href={props.whatsappHref ?? undefined}
            target="_blank"
            rel="noopener noreferrer"
          >
            Escribirle por WhatsApp
          </a>
          {search.code ? (
            <Link href={`/rival/p/${search.code}`} className="rs-ghost">
              Ver partido
            </Link>
          ) : null}
        </div>
      </>
    )
  }

  if (state === 'pending') {
    return (
      <>
        <div className="rs-search-card">
          <b>Ya te postulaste</b>
          <p>Quien armó el partido tiene que aceptarte. Si quedás, te avisamos por mail.</p>
        </div>
        <SheetError error={act.error} />
        <div className="mt-4 grid justify-items-center gap-2.5">
          <BrowseLink canBrowse={props.canBrowse} className="rs-cta w-full" />
          <button
            type="button"
            className="rs-link"
            disabled={act.pending}
            onClick={() =>
              act.run(
                () => props.actions.withdrawAction(id),
                () => router.refresh(),
              )
            }
          >
            {act.pending ? 'Retirando…' : 'Retirar mi postulación'}
          </button>
        </div>
      </>
    )
  }

  return <ApplyBlock {...props} />
}

type Choice = { role: SearchRole | null; label: string }

function choicesOf(search: SearchPublic): Choice[] {
  if (search.rival) return [{ role: null, label: 'Jugarles' }]
  const both = search.needPlayers > 0 && search.needGoalkeeper
  const out: Choice[] = []
  if (search.needPlayers > 0) {
    out.push({ role: 'field', label: both ? 'Ir de jugador' : 'Postularme de jugador' })
  }
  if (search.needGoalkeeper) {
    out.push({ role: 'goalkeeper', label: both ? 'Ir de arquero' : 'Postularme de arquero' })
  }
  return out
}

function applyNote(search: SearchPublic, blocked: boolean): string {
  if (!search.rival) {
    return 'Quien armó el partido va a ver tu apodo, tu foto si tenés una, el puesto y cuántos partidos jugaste en los últimos 12 meses. Si te acepta, entrás al partido y te pasamos su WhatsApp.'
  }
  return blocked
    ? 'Para jugarles tenés que ser capitán o subcapitán de un club con 5 jugadores o más.'
    : 'Su capitán va a ver el nombre y el escudo de tu club y tu apodo. Si acepta, te pasamos su WhatsApp.'
}

/** El aviso abierto: qué se comparte, el botón y "Denunciar aviso". */
function ApplyBlock({ search, id, signedIn, gates, nickname, actions, canBrowse }: Props) {
  const router = useRouter()
  const send = useSheetAction()
  const [askCard, setAskCard] = useState<{ role: SearchRole | null } | null>(null)
  const [report, setReport] = useState(false)
  const blocked = search.rival && signedIn && !search.canChallenge

  function apply(role: SearchRole | null) {
    send.run(
      async () => {
        const res = await actions.applyAction(id, role)
        if (!res.success && res.code === 'welcome_required') {
          setAskCard({ role })
          return { success: true as const }
        }
        return res
      },
      () => router.refresh(),
    )
  }

  return (
    <>
      {search.rival ? null : (
        <p className="rs-hero-quota mt-3">
          <span>
            <strong>{search.startersCount}</strong> de {search.maxStarters} van
          </span>
        </p>
      )}
      <p className="rs-note text-left">{applyNote(search, blocked)}</p>
      {blocked ? <BrowseLink canBrowse={canBrowse} className="rs-cta mt-4 w-full" /> : null}
      {signedIn ? (
        <p className="mt-10 text-center">
          <button type="button" className="rs-link rs-link--quiet" onClick={() => setReport(true)}>
            Denunciar aviso
          </button>
        </p>
      ) : null}

      {blocked ? null : (
        <>
          {send.error ? (
            <div className="rs-dock-note">
              <SheetError error={send.error} />
            </div>
          ) : null}
          <div className="rs-dock">
            {gates ??
              choicesOf(search).map((c, i) => (
                <button
                  key={c.label}
                  type="button"
                  className={i === 0 ? 'rs-cta' : 'rs-ghost'}
                  disabled={send.pending}
                  aria-busy={send.pending}
                  onClick={() => apply(c.role)}
                >
                  {send.pending ? 'Enviando…' : c.label}
                </button>
              ))}
          </div>
        </>
      )}

      {askCard ? (
        <NicknameSheet
          open
          onOpenChange={(o) => {
            if (!o) setAskCard(null)
          }}
          defaultNickname={nickname}
          submitLabel="Listo, me postulo"
          onSubmit={async (value) => {
            const res = await actions.acceptCardAndApplyAction(id, askCard.role, value)
            if (!res.success) return { error: res.error }
            setAskCard(null)
            router.refresh()
            return null
          }}
        />
      ) : null}
      {report ? (
        <ReportSheet id={id} action={actions.reportAction} onClose={() => setReport(false)} />
      ) : null}
    </>
  )
}

function ReportSheet({
  id,
  action,
  onClose,
}: {
  id: string
  action: ReportSearchAction
  onClose: () => void
}) {
  const send = useSheetAction()
  const [sent, setSent] = useState(false)

  return (
    <StadiumSheet
      open
      onOpenChange={(o) => (o ? null : onClose())}
      title="Denunciar aviso"
      description={sent ? 'Gracias. Lo vamos a revisar.' : 'Elegí el motivo.'}
    >
      <SheetError error={send.error} />
      <div className="rs-stack">
        {sent ? (
          <button type="button" className="rs-ghost" onClick={onClose}>
            Cerrar
          </button>
        ) : (
          RIVAL_REPORT_REASONS.map((reason) => (
            <button
              key={reason}
              type="button"
              className="rs-ghost"
              disabled={send.pending}
              onClick={() =>
                send.run(
                  () => action(id, reason),
                  () => setSent(true),
                )
              }
            >
              {REPORT_LABELS[reason]}
            </button>
          ))
        )}
      </div>
    </StadiumSheet>
  )
}
