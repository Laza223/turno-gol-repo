'use client'

import { useRouter } from 'next/navigation'
import { useId, useState } from 'react'
import { buildGroupShareHref } from '@/lib/booking/group-share'
import { playedText } from '@/modules/rival/card-display'
import { initialOf, matchdayDayTime } from '@/modules/rival/matchday-display'
import { buildSearchMessage, searchSummary } from '@/modules/rival/search-display'
import type { MatchSearch, SearchApplicant } from '@/modules/rival/search.types'
import { ClubCrest } from '../club/ClubArt'
import { DotsButton, PersonMenuSheet, type SafetyActions } from '../safety/PersonSheets'
import { ConfirmStepSheet } from '../stadium/ConfirmStepSheet'
import { SheetError, useSheetAction } from '../stadium/sheet-action'
import { StadiumSheet } from '../stadium/StadiumSheet'
import type {
  CloseSearchAction,
  DecideApplicationAction,
  PublishSearchAction,
} from '../search-actions'

export type MatchSearchData = {
  code: string
  tenantName: string
  startsAt: Date
  format: number
  /** Lugares libres y arqueros ya anotados (no aplica a un partido de club). */
  freeSlots: number
  goalkeepers: number
  /** Partido de club: se busca rival. */
  club: boolean
  /** En la lista, con turno reservado, antes de la hora y con algo para buscar. */
  canPublish: boolean
  search: MatchSearch | null
  applicants: SearchApplicant[]
  defaultPhone: string
  /** `https://…/rival/aviso/`, para "Pasar aviso". */
  avisoBase: string
}

type Actions = {
  publishAction: PublishSearchAction
  closeAction: CloseSearchAction
  decideAction: DecideApplicationAction
}

/** "Se busca" dentro de La cancha, para quien maneja el partido (maquetas 4A a 4C). */
export function MatchSearchPanel({
  data,
  safety,
  ...actions
}: { data: MatchSearchData; safety?: SafetyActions | undefined } & Actions) {
  const [sheet, setSheet] = useState<'publish' | 'applicants' | null>(null)
  const { search } = data
  const published = search !== null && !search.hidden && (search.isOpen || search.pending > 0)

  return (
    <>
      {search?.hidden ? (
        <div className="rs-amber">
          El aviso de este partido se ocultó por denuncias, así que no se puede publicar otro.
        </div>
      ) : null}

      {published ? (
        <PublishedCard
          data={data}
          search={search}
          closeAction={actions.closeAction}
          onApplicants={() => setSheet('applicants')}
        />
      ) : null}

      {!published && !search?.hidden && data.canPublish ? (
        <button
          type="button"
          className="rs-ghost rs-ghost--green mt-2 w-full"
          onClick={() => setSheet('publish')}
        >
          {data.club ? 'Buscar rival' : 'Buscar gente'}
        </button>
      ) : null}

      {sheet === 'publish' ? (
        <PublishSheet data={data} action={actions.publishAction} onClose={() => setSheet(null)} />
      ) : null}
      {sheet === 'applicants' && search ? (
        <Applicants
          data={data}
          search={search}
          action={actions.decideAction}
          safety={safety}
          onClose={() => setSheet(null)}
        />
      ) : null}
    </>
  )
}

/** La lista de postulados y el menú de cada uno, que la tapa y al cerrarse vuelve a ella. */
function Applicants({
  data,
  search,
  action,
  safety,
  onClose,
}: {
  data: MatchSearchData
  search: MatchSearch
  action: DecideApplicationAction
  safety: SafetyActions | undefined
  onClose: () => void
}) {
  const [picked, setPicked] = useState<SearchApplicant | null>(null)
  if (picked && safety) {
    return <ApplicantMenu applicant={picked} safety={safety} onClose={() => setPicked(null)} />
  }
  return (
    <ApplicantsSheet
      code={data.code}
      search={search}
      applicants={data.applicants}
      action={action}
      onClose={onClose}
      onOptions={safety ? setPicked : null}
    />
  )
}

/** Los tres puntos de un postulado: la persona y, si vino con club, el nombre del club. */
function ApplicantMenu({
  applicant,
  safety,
  onClose,
}: {
  applicant: SearchApplicant
  safety: SafetyActions
  onClose: () => void
}) {
  const ref = applicant.applicationId
  const nameOption = applicant.club
    ? {
        label: 'Denunciar el nombre del club',
        name: applicant.club.name,
        target: { kind: 'club_application' as const, ref, code: null },
      }
    : null
  return (
    <PersonMenuSheet
      person={{ kind: 'application', ref, code: null }}
      name={applicant.nickname}
      safety={safety}
      {...(nameOption ? { nameOption } : {})}
      onClose={onClose}
    />
  )
}

function closeWarning(pending: number): string {
  if (pending === 0) return 'El aviso deja de verse en RIVAL.'
  return pending === 1
    ? 'Hay 1 persona esperando. Si cerrás el aviso, queda afuera.'
    : `Hay ${pending} personas esperando. Si cerrás el aviso, quedan afuera.`
}

/** La tarjeta del aviso ya publicado (maqueta 4B). */
function PublishedCard({
  data,
  search,
  closeAction,
  onApplicants,
}: {
  data: MatchSearchData
  search: MatchSearch
  closeAction: CloseSearchAction
  onApplicants: () => void
}) {
  const router = useRouter()
  const [closing, setClosing] = useState(false)

  return (
    <section className="rs-search-card" aria-label="Tu aviso">
      <b>
        {search.isOpen
          ? searchSummary(search)
          : data.freeSlots === 0
            ? 'Listo, ya están todos'
            : 'El aviso se cerró'}
      </b>
      <p>
        {search.isOpen
          ? `Publicado en RIVAL hasta ${matchdayDayTime(data.startsAt)}.${search.pending === 0 ? ' Te avisamos por mail cuando se postule el primero.' : ''}`
          : 'Ya no se ve en RIVAL. Podés descartar a quienes quedaron esperando.'}
      </p>
      {search.pending > 0 ? (
        <button type="button" className="rs-cta w-full" onClick={onApplicants}>
          {search.pending === 1 ? 'Ver 1 postulado' : `Ver ${search.pending} postulados`}
        </button>
      ) : null}
      {search.isOpen ? (
        <div className="rs-search-row">
          <a
            className="rs-ghost"
            href={buildGroupShareHref(
              buildSearchMessage(
                search,
                data,
                matchdayDayTime(data.startsAt),
                `${data.avisoBase}${search.id}`,
              ),
            )}
            target="_blank"
            rel="noopener noreferrer"
          >
            Pasar aviso
          </a>
          <button type="button" className="rs-ghost" onClick={() => setClosing(true)}>
            Dejar de buscar
          </button>
        </div>
      ) : null}
      {closing ? (
        <ConfirmStepSheet
          title="¿Dejás de buscar?"
          description={closeWarning(search.pending)}
          confirmLabel="Sí, dejar de buscar"
          pendingLabel="Cerrando…"
          action={() => closeAction(data.code, search.id)}
          onDone={() => {
            setClosing(false)
            router.refresh()
          }}
          onBack={() => setClosing(false)}
        />
      ) : null}
    </section>
  )
}

function PublishSheet({
  data,
  action,
  onClose,
}: {
  data: MatchSearchData
  action: PublishSearchAction
  onClose: () => void
}) {
  const router = useRouter()
  const id = useId()
  const canGoalkeeper = !data.club && data.goalkeepers < 2
  const [goalkeeper, setGoalkeeper] = useState(canGoalkeeper && data.goalkeepers === 0)
  // Arranca en todos los lugares libres: el apurado publicaba por uno solo.
  const [players, setPlayers] = useState(() => Math.max(0, data.freeSlots - (goalkeeper ? 1 : 0)))
  const [phone, setPhone] = useState(data.defaultPhone)
  const send = useSheetAction()
  const nothing = !data.club && players === 0 && !goalkeeper

  function submit(e: React.FormEvent) {
    e.preventDefault()
    send.run(
      () => action(data.code, { players, goalkeeper, rival: data.club, phone }),
      () => {
        onClose()
        router.refresh()
      },
    )
  }

  return (
    <StadiumSheet
      open
      onOpenChange={(o) => (o ? null : onClose())}
      title={data.club ? 'Buscar rival' : '¿Qué les falta?'}
      description={
        data.club
          ? 'El aviso muestra tu club, el día, la hora y el complejo.'
          : data.freeSlots === 1
            ? 'Hay 1 lugar libre.'
            : `Hay ${data.freeSlots} lugares libres.`
      }
    >
      <form onSubmit={submit}>
        {data.club ? null : (
          <NeedFields
            freeSlots={data.freeSlots}
            canGoalkeeper={canGoalkeeper}
            players={players}
            goalkeeper={goalkeeper}
            onPlayers={setPlayers}
            onGoalkeeper={setGoalkeeper}
          />
        )}
        <div className="rs-field">
          <label htmlFor={`${id}-phone`}>Tu WhatsApp</label>
          <input
            id={`${id}-phone`}
            className="rs-input"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="11 2345 6789"
            required
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
        </div>
        <p className="rs-note text-left">
          Lo ven solo las personas aceptadas, para escribirte. Deja de verse cuando empieza el
          partido.
        </p>
        <SheetError error={send.error} />
        <div className="rs-stack">
          <button
            type="submit"
            className="rs-cta"
            disabled={send.pending || nothing}
            aria-busy={send.pending}
          >
            {send.pending ? 'Publicando…' : 'Publicar aviso'}
          </button>
        </div>
      </form>
    </StadiumSheet>
  )
}

/** Cuántos jugadores faltan y si también arquero, sin pasar los lugares libres. */
function NeedFields({
  freeSlots,
  canGoalkeeper,
  players,
  goalkeeper,
  onPlayers,
  onGoalkeeper,
}: {
  freeSlots: number
  canGoalkeeper: boolean
  players: number
  goalkeeper: boolean
  onPlayers: (n: number) => void
  onGoalkeeper: (v: boolean) => void
}) {
  const id = useId()
  const maxPlayers = Math.max(0, freeSlots - (goalkeeper ? 1 : 0))

  function toggleGoalkeeper() {
    const next = !goalkeeper
    onGoalkeeper(next)
    if (next && players > freeSlots - 1) onPlayers(freeSlots - 1)
  }

  return (
    <>
      <div className="rs-search-line">
        <span id={`${id}-players`}>Jugadores</span>
        <div className="rs-stepper" role="group" aria-labelledby={`${id}-players`}>
          <button
            type="button"
            aria-label="Un jugador menos"
            disabled={players <= 0}
            onClick={() => onPlayers(players - 1)}
          >
            −
          </button>
          <output>{players}</output>
          <button
            type="button"
            aria-label="Un jugador más"
            disabled={players >= maxPlayers}
            onClick={() => onPlayers(players + 1)}
          >
            +
          </button>
        </div>
      </div>
      {canGoalkeeper ? (
        <div className="rs-search-line">
          <span>Arquero</span>
          <button
            type="button"
            className="rs-pill"
            aria-pressed={goalkeeper}
            onClick={toggleGoalkeeper}
          >
            {goalkeeper ? 'Buscamos arquero' : 'Sumar arquero'}
          </button>
        </div>
      ) : null}
    </>
  )
}

function offer(a: SearchApplicant): string {
  if (a.club) return a.club.name
  const role = a.role === 'goalkeeper' ? 'Se ofrece de arquero' : 'Se ofrece de jugador'
  const played = playedText(a.played)
  return played ? `${role} · ${played}` : role
}

function ApplicantsSheet({
  code,
  search,
  applicants,
  action,
  onClose,
  onOptions,
}: {
  code: string
  search: MatchSearch
  applicants: SearchApplicant[]
  action: DecideApplicationAction
  onClose: () => void
  onOptions: ((applicant: SearchApplicant) => void) | null
}) {
  const router = useRouter()
  const decide = useSheetAction()
  const [discarding, setDiscarding] = useState<SearchApplicant | null>(null)

  if (discarding) {
    return (
      <ConfirmStepSheet
        title={`¿Descartar a ${discarding.nickname}?`}
        description="Le aparece que ese lugar ya no está. No se puede deshacer."
        confirmLabel="Sí, descartar"
        pendingLabel="Descartando…"
        action={() => action(code, search.id, discarding.applicationId, false)}
        onDone={() => {
          setDiscarding(null)
          router.refresh()
        }}
        onBack={() => setDiscarding(null)}
      />
    )
  }

  return (
    <StadiumSheet
      open
      onOpenChange={(o) => (o ? null : onClose())}
      title="Postulados"
      description={
        !search.isOpen
          ? 'El aviso se cerró: ya no se puede aceptar. A quien descartes le aparece que ese lugar ya no está.'
          : search.rival
            ? 'Al aceptar, su club juega este partido y puede escribir por WhatsApp. Si lo descartás, le aparece que ese lugar ya no está.'
            : 'Al aceptar entra al partido y puede escribir por WhatsApp al número del aviso. No entra al grupo ni ve la tabla. Si lo descartás, le aparece que ese lugar ya no está.'
      }
    >
      <SheetError error={decide.error} />
      {applicants.length === 0 ? <p className="rs-note">No queda nadie esperando.</p> : null}
      <ul className="rs-search-people">
        {applicants.map((a) => (
          <li key={a.applicationId}>
            <div className="rs-search-person">
              {a.club ? (
                <ClubCrest look={a.club.look} size={44} />
              ) : (
                <span className="rs-avatar" aria-hidden="true">
                  {a.avatarUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element -- R2, mismo patrón que el plantel
                    <img src={a.avatarUrl} alt="" />
                  ) : (
                    initialOf(a.nickname)
                  )}
                </span>
              )}
              <span className="min-w-0 flex-1">
                <b>{a.nickname}</b>
                <small>{offer(a)}</small>
              </span>
              {onOptions ? <DotsButton name={a.nickname} onClick={() => onOptions(a)} /> : null}
            </div>
            <div className="rs-search-row">
              {/* Con el aviso cerrado ya no queda lugar: aceptar daría siempre error. */}
              {search.isOpen ? (
                <button
                  type="button"
                  className="rs-cta"
                  aria-label={`Aceptar a ${a.nickname}`}
                  disabled={decide.pending}
                  onClick={() =>
                    decide.run(
                      () => action(code, search.id, a.applicationId, true),
                      () => router.refresh(),
                    )
                  }
                >
                  Aceptar
                </button>
              ) : null}
              <button
                type="button"
                className="rs-ghost"
                aria-label={`Descartar a ${a.nickname}`}
                disabled={decide.pending}
                onClick={() => setDiscarding(a)}
              >
                Descartar
              </button>
            </div>
          </li>
        ))}
      </ul>
    </StadiumSheet>
  )
}
