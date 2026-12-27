'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState, type ReactNode } from 'react'
import {
  ArrowLeftIcon,
  DotsThreeIcon,
  FlagIcon,
  SealCheckIcon,
  WhatsappLogoIcon,
} from '@phosphor-icons/react/ssr'
import { GlassNicknameSheet } from '@/app/(player)/hoy/GlassNicknameSheet'
import { formatLabel } from '@/components/public/courtFacets'
import { Button, buttonVariants } from '@/components/ui/button'
import { GlassSheetContent } from '@/components/ui/glass-sheet'
import { Sheet } from '@/components/ui/sheet'
import { cn } from '@/lib/utils'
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
import { useSheetAction } from '../../stadium/sheet-action'
import '@/components/booking/reserva.css'
import '@/components/world/portal-app.css'
import '@/app/(public)/[slug]/se-busca/[id]/se-busca.css'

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
  /** Sin sesión: el botón que abre el ingreso. */
  gates: ReactNode | null
  actions: SearchViewActions
  /** Bloquear y denunciar a quien publicó: solo para quien fue aceptado. */
  safety?: SafetyActions | undefined
}

type State = 'manage' | 'accepted' | 'over' | 'pending' | 'gone' | 'open'

function stateOf(s: SearchPublic, hasContact: boolean): State {
  if (s.canManage) return 'manage'
  if (s.myStatus === 'accepted' && s.amIn) return hasContact ? 'accepted' : 'over'
  if (s.myStatus === 'pending' && s.isOpen) return 'pending'
  if (s.myStatus === 'rejected' || !s.isOpen) return 'gone'
  return 'open'
}

const whereOf = (s: SearchPublic) =>
  `${matchdayDayTime(s.startsAt)} · ${s.tenantName} · ${formatLabel(s.format)}`

const whenOf = (s: SearchPublic, now: Date) => {
  const label = searchDayLabel(s.startsAt, now)
  return label === 'Hoy' || label === 'Mañana'
    ? `${label} · ${matchdayDayTime(s.startsAt)}`
    : matchdayDayTime(s.startsAt)
}

function pill(variant: 'pill' | 'pill-glass' | 'pill-link') {
  return buttonVariants({
    variant,
    size: 'pill',
    className: cn('w-full', variant === 'pill-glass' && 'backdrop-filter-none'),
  })
}

/**
 * Detalle unificado de aviso "Se busca" en vidrio Nocturna (IA-RIVAL §3.7).
 * Comparte la misma estructura visual con `/[slug]/se-busca/[id]`: cabecera con `←` y menú `···`
 * (reporte/bloqueo sin competir con el dock), tarjeta en vidrio y dock inferior único.
 */
export function SearchView(props: Props) {
  const state = stateOf(props.search, props.whatsappHref !== null)
  const canReport = props.signedIn && state === 'open'
  const canManagePublisher = Boolean(props.safety && props.search.myStatus === 'accepted')
  const showMenu = canReport || canManagePublisher
  const [menuOpen, setMenuOpen] = useState(false)
  const [reportOpen, setReportOpen] = useState(false)
  const [publisherOpen, setPublisherOpen] = useState(false)

  return (
    <div className="portal-ambient sb pb-32">
      <div className="rv-col">
        <header className="sb-bar">
          <Link
            href="/rival"
            aria-label="Volver"
            className="glass-painted inline-grid size-11 place-items-center rounded-full text-portal-ink focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-portal-green"
          >
            <ArrowLeftIcon className="size-5" aria-hidden />
          </Link>
          <span className="pa-tag pa-tag--off text-xs font-semibold">RIVAL</span>
          {showMenu ? (
            <button
              type="button"
              aria-label="Más opciones"
              onClick={() => setMenuOpen(true)}
              className="glass-painted inline-grid size-11 place-items-center rounded-full text-portal-ink focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-portal-green"
            >
              <DotsThreeIcon className="size-6" weight="bold" aria-hidden />
            </button>
          ) : (
            <span className="size-11" aria-hidden />
          )}
        </header>

        {state === 'over' || state === 'gone' ? (
          <ClosedSearch {...props} state={state} />
        ) : (
          <LiveSearch {...props} state={state} />
        )}
      </div>

      <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
        <GlassSheetContent title="Opciones del aviso">
          <div className="grid gap-2.5 text-portal-ink">
            {canReport ? (
              <Button
                type="button"
                variant="pill-glass"
                size="pill"
                className="w-full justify-start px-4 backdrop-filter-none"
                onClick={() => {
                  setMenuOpen(false)
                  setReportOpen(true)
                }}
              >
                <FlagIcon className="size-5" aria-hidden />
                Denunciar aviso
              </Button>
            ) : null}
            {canManagePublisher ? (
              <Button
                type="button"
                variant="pill-glass"
                size="pill"
                className="w-full justify-start px-4 backdrop-filter-none"
                onClick={() => {
                  setMenuOpen(false)
                  setPublisherOpen(true)
                }}
              >
                <FlagIcon className="size-5" aria-hidden />
                Denunciar o bloquear a quien publicó
              </Button>
            ) : null}
          </div>
        </GlassSheetContent>
      </Sheet>

      {reportOpen ? (
        <ReportSheet
          id={props.id}
          action={props.actions.reportAction}
          onClose={() => setReportOpen(false)}
        />
      ) : null}

      {publisherOpen && props.safety ? (
        <PersonMenuSheet
          person={{ kind: 'publisher', ref: props.id, code: null }}
          safety={props.safety}
          onClose={() => setPublisherOpen(false)}
        />
      ) : null}
    </div>
  )
}

function ClosedSearch({ state, search, now }: Props & { state: 'over' | 'gone' }) {
  if (state === 'over') {
    const started = search.startsAt.getTime() <= now.getTime()
    return (
      <section className="sb-head">
        <p className="sb-kicker">Se busca</p>
        <h1 className="rv-h1">{started ? 'Este aviso ya cerró' : 'El WhatsApp ya no se ve'}</h1>
        <p className="rv-sub">{whereOf(search)}</p>
        <p className="sb-note mt-2">
          {started ? 'El WhatsApp ya no se ve. ' : null}
          Mirá el partido para saber cómo quedó.
        </p>
        <div className="mt-6 grid gap-2.5">
          {search.code ? (
            <Link href={`/rival/p/${search.code}`} className={pill('pill')}>
              Ver partido
            </Link>
          ) : null}
          <Link href="/rival" className={pill('pill-link')}>
            Ver otros avisos
          </Link>
        </div>
      </section>
    )
  }

  return (
    <section className="sb-head">
      <p className="sb-kicker">Se busca</p>
      <h1 className="rv-h1">Ese lugar ya no está</h1>
      <p className="rv-sub">{whereOf(search)}</p>
      <div className="mt-6">
        <Link href="/rival" className={pill('pill')}>
          Ver otros avisos
        </Link>
      </div>
    </section>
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
      <div className="sb-head">
        <div className="flex flex-wrap items-center justify-center gap-2">
          <span className="pa-tag">{search.rival ? 'Buscan rival' : 'Se busca'}</span>
          {state !== 'manage' || search.isOpen ? (
            <span className="pa-tag pa-tag--off inline-flex items-center gap-1">
              <SealCheckIcon className="size-3.5 text-portal-green" aria-hidden />
              Turno reservado
            </span>
          ) : null}
        </div>
        <h1 className="rv-h1">{headlineOf(state, search, now)}</h1>
        <p className="sb-when">{whenOf(search, now)}</p>
      </div>

      <div className="sb-card glass-painted">
        <div>
          <b>{search.tenantName}</b>
          <p className="rv-small">
            {search.courtName ? `${search.courtName} · ` : ''}
            {formatLabel(search.format)}
          </p>
        </div>
        {search.club ? (
          <>
            <hr />
            <div className="flex items-center gap-3">
              <ClubCrest look={search.club.look} size={48} />
              <span className="text-base font-semibold text-portal-ink">{search.club.name}</span>
            </div>
          </>
        ) : null}
        {!search.rival ? (
          <>
            <hr />
            <p className="sb-line tabular-nums">
              <strong className="font-semibold text-portal-ink">{search.startersCount}</strong> de{' '}
              {search.maxStarters} confirmados
            </p>
          </>
        ) : null}
        <hr />
        <p className="sb-line">
          <SealCheckIcon className="text-portal-green" aria-hidden />
          La cancha ya está reservada
        </p>
      </div>

      <Body {...props} />
    </>
  )
}

function Body(props: Props & { state: LiveState }) {
  const { state, search, id } = props
  const router = useRouter()
  const act = useSheetAction()

  if (state === 'manage') {
    return (
      <div className="rv-stack">
        <p className="sb-note">
          Este es el aviso de tu partido. Los postulados se ven y se aceptan desde el partido.
        </p>
        {search.code ? (
          <Link href={`/rival/p/${search.code}`} className={pill('pill')}>
            Ver partido
          </Link>
        ) : null}
      </div>
    )
  }

  if (state === 'accepted') {
    return (
      <div className="rv-stack">
        <p className="sb-note">
          {search.rival
            ? 'Tu equipo juega este partido. Escribile a quien lo armó para coordinar.'
            : `Vas de ${search.myRole === 'goalkeeper' ? 'arquero' : 'jugador'}. Escribile a quien armó el partido para avisarle que llegás.`}
        </p>
        {props.whatsappHref ? (
          <a
            href={props.whatsappHref}
            target="_blank"
            rel="noopener noreferrer"
            className={pill('pill')}
          >
            <WhatsappLogoIcon aria-hidden className="size-5" />
            Escribirle por WhatsApp
          </a>
        ) : null}
        {search.code ? (
          <Link href={`/rival/p/${search.code}`} className={pill('pill-glass')}>
            Ver partido
          </Link>
        ) : null}
      </div>
    )
  }

  if (state === 'pending') {
    return (
      <div className="rv-stack">
        <div className="pa-note">
          <strong className="text-portal-ink">Ya te postulaste</strong>
          <span>Quien armó el partido tiene que aceptarte. Si quedás, te avisamos por mail.</span>
        </div>
        {act.error ? (
          <p role="alert" className="rv-err text-center">
            {act.error}
          </p>
        ) : null}
        <Link href="/rival" className={pill('pill')}>
          Ver otros avisos
        </Link>
        <Button
          type="button"
          variant="pill-link"
          size="pill"
          className="w-full"
          disabled={act.pending}
          onClick={() =>
            act.run(
              () => props.actions.withdrawAction(id),
              () => router.refresh(),
            )
          }
        >
          {act.pending ? 'Retirando…' : 'Retirar mi postulación'}
        </Button>
      </div>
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
    return 'Quien armó el partido va a ver tu apodo, tu foto si tenés una y tu puesto. Si te acepta, entrás al partido y te pasamos su WhatsApp.'
  }
  return blocked
    ? 'Para jugarles tenés que ser capitán o subcapitán de un club con 5 jugadores o más.'
    : 'Su capitán va a ver el nombre de tu equipo y tu apodo. Si acepta, te pasamos su WhatsApp.'
}

function ApplyBlock({ search, id, signedIn, gates, nickname, actions }: Props) {
  const router = useRouter()
  const send = useSheetAction()
  const [askCard, setAskCard] = useState<{ role: SearchRole | null } | null>(null)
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
      <p className="sb-note">{applyNote(search, blocked)}</p>
      {blocked ? (
        <div className="mt-4">
          <Link href="/rival" className={pill('pill')}>
            Ver otros avisos
          </Link>
        </div>
      ) : (
        <div className="sb-dock">
          <div className="rv-col grid gap-2">
            {send.error ? (
              <p role="alert" className="rv-err text-center">
                {send.error}
              </p>
            ) : null}
            <div className="flex flex-wrap gap-2">
              {gates ??
                choicesOf(search).map((c, i) => (
                  <Button
                    key={c.label}
                    type="button"
                    variant={i === 0 ? 'pill' : 'pill-glass'}
                    size="pill"
                    className={cn('flex-1', i > 0 && 'backdrop-filter-none')}
                    disabled={send.pending}
                    aria-busy={send.pending || undefined}
                    onClick={() => apply(c.role)}
                  >
                    {send.pending ? 'Enviando…' : c.label}
                  </Button>
                ))}
            </div>
          </div>
        </div>
      )}

      {askCard ? (
        <GlassNicknameSheet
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
    <Sheet open onOpenChange={(o) => (o ? null : onClose())}>
      <GlassSheetContent title="Denunciar aviso">
        <div className="grid gap-3 text-portal-ink">
          <p className="text-[15px] text-portal-soft">
            {sent ? 'Gracias. Lo vamos a revisar.' : 'Elegí el motivo.'}
          </p>
          {send.error ? (
            <p role="alert" className="rv-err">
              {send.error}
            </p>
          ) : null}
          {sent ? (
            <Button
              type="button"
              variant="pill-glass"
              size="pill"
              className="w-full backdrop-filter-none"
              onClick={onClose}
            >
              Cerrar
            </Button>
          ) : (
            RIVAL_REPORT_REASONS.map((reason) => (
              <Button
                key={reason}
                type="button"
                variant="pill-glass"
                size="pill"
                className="w-full justify-start px-4 backdrop-filter-none"
                disabled={send.pending}
                onClick={() =>
                  send.run(
                    () => action(id, reason),
                    () => setSent(true),
                  )
                }
              >
                {REPORT_LABELS[reason]}
              </Button>
            ))
          )}
        </div>
      </GlassSheetContent>
    </Sheet>
  )
}
