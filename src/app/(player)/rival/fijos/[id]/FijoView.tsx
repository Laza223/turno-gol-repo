'use client'

import { SlidersHorizontalIcon } from '@phosphor-icons/react/ssr'
import Link from 'next/link'
import { unstable_rethrow } from 'next/navigation'
import { startTransition, useState, useTransition } from 'react'
import { fijoEmptyTableText, fijoHeading } from '@/modules/rival/fijo-display'
import type { FijoMember, FijoPage } from '@/modules/rival/fijo.types'
import { RIVAL_OFFLINE_MESSAGE } from '@/modules/rival/rival-copy'
import type {
  LeaveFijoAction,
  LoadFijoHistoryAction,
  SetFijoAdminAction,
  RemoveFijoMemberAction,
  RenameFijoAction,
  SetFijoSlotAction,
} from '../../fijo-actions'
import { FijoHistory, FijoRoster, FijoTable } from './FijoSections'
import { BackLink } from '../../stadium/BackLink'
import { NameReportSheet, type SafetyActions } from '../../safety/PersonSheets'
import { MemberSheet, SettingsSheet } from './FijoSheets'

type Tab = 'table' | 'history' | 'roster'

const TABS: { id: Tab; label: string }[] = [
  { id: 'table', label: 'Tabla' },
  { id: 'history', label: 'Historial' },
  { id: 'roster', label: 'Plantel' },
]

/** El mismo tope que `FIJO_HISTORY_PAGE`: con una tanda llena puede haber más. */
const HISTORY_PAGE = 20

type Props = {
  data: FijoPage
  now: Date
  /** La próxima fecha y si ya dije "Voy" (la misma línea que en Mis Fijos). */
  next?: { text: string; pending: boolean } | null
  /** A dónde va la flecha si no hay una pantalla anterior. */
  backHref: string
  renameAction: RenameFijoAction
  setSlotAction: SetFijoSlotAction
  setAdminAction: SetFijoAdminAction
  removeAction: RemoveFijoMemberAction
  leaveAction: LeaveFijoAction
  historyAction: LoadFijoHistoryAction
  /** Bloquear y denunciar (Sprint 4). */
  safety?: SafetyActions | undefined
}

/** La pantalla del grupo (maquetas 1B a 1J): tabla, historial, plantel y ajustes. */
export function FijoView(props: Props) {
  const { data, now } = props
  const { summary } = data
  const { title, subtitle } = fijoHeading(summary)
  const [tab, setTab] = useState<Tab>('table')
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [member, setMember] = useState<FijoMember | null>(null)
  const [naming, setNaming] = useState(false)
  // Las tandas pedidas con "Ver más" van aparte: la primera la trae el servidor y se refresca.
  const [older, setOlder] = useState<FijoPage['history']>([])
  const [hasMore, setHasMore] = useState(data.history.length === HISTORY_PAGE)
  const [error, setError] = useState<string | null>(null)
  const [pending, startLoad] = useTransition()
  const history = [...data.history, ...older]

  function loadMore() {
    const last = history.at(-1)
    if (!last) return
    setError(null)
    startLoad(async () => {
      try {
        const res = await props.historyAction(summary.id, last.startsAt.toISOString())
        startTransition(() => {
          if (!res.success) return setError(res.error)
          setOlder((rows) => [...rows, ...res.rows])
          setHasMore(res.rows.length === HISTORY_PAGE)
        })
      } catch (err) {
        unstable_rethrow(err)
        startTransition(() => setError(RIVAL_OFFLINE_MESSAGE))
      }
    })
  }

  return (
    <main className="rs-screen">
      <header className="rs-top">
        <BackLink href={props.backHref} />
        <button
          type="button"
          className="rs-icon-btn"
          aria-label="Ajustes del Fijo"
          onClick={() => setSettingsOpen(true)}
        >
          <SlidersHorizontalIcon aria-hidden="true" />
        </button>
      </header>
      <h1 className="rs-h1">{title}</h1>
      <p className="rs-when">{subtitle}</p>
      {props.next ? (
        <p className="rs-next" data-pending={props.next.pending}>
          {props.next.text}
        </p>
      ) : null}

      <nav className="rs-tabs" aria-label="Qué ver del grupo">
        {TABS.map((t) => (
          <button key={t.id} type="button" aria-pressed={tab === t.id} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </nav>

      {tab === 'table' ? (
        summary.countedDates === 0 ? (
          <div className="rs-empty">
            <h2>La tabla todavía está en cero</h2>
            <p>{fijoEmptyTableText(summary.pending)}</p>
            {summary.pending ? (
              <Link href={`/rival/p/${summary.pending.code}`} className="rs-cta">
                Buscar nuestro turno
              </Link>
            ) : null}
          </div>
        ) : (
          <>
            {summary.pending ? (
              <div className="rs-amber mb-3">
                {fijoEmptyTableText(summary.pending)}
                <Link href={`/rival/p/${summary.pending.code}`} className="rs-link block">
                  Buscar nuestro turno
                </Link>
              </div>
            ) : null}
            <FijoTable rows={data.table} />
          </>
        )
      ) : null}
      {tab === 'history' ? (
        <>
          <FijoHistory rows={history} now={now} />
          {hasMore ? (
            <button
              type="button"
              className="rs-ghost mt-3 w-full"
              disabled={pending}
              aria-busy={pending}
              onClick={loadMore}
            >
              {pending ? 'Cargando…' : 'Ver más'}
            </button>
          ) : null}
          {error ? (
            <p role="alert" className="rs-error">
              {error}
            </p>
          ) : null}
        </>
      ) : null}
      {tab === 'roster' ? (
        <>
          <FijoRoster
            members={data.roster}
            hasMenu={summary.isAdmin || props.safety !== undefined}
            onMenu={setMember}
            inviteHref={
              summary.nextCode
                ? `/rival/p/${summary.nextCode}?pasar=1`
                : `/rival/armar?fijo=${summary.id}`
            }
            hasNext={summary.nextCode !== null}
          />
          {props.safety && summary.nameIsCustom ? (
            <p className="mt-2 text-center">
              <button type="button" className="rs-link" onClick={() => setNaming(true)}>
                Denunciar el nombre del grupo
              </button>
            </p>
          ) : null}
        </>
      ) : null}

      <div className="rs-dock">
        {summary.nextCode ? (
          <Link href={`/rival/p/${summary.nextCode}`} className="rs-cta">
            Ver el próximo partido
          </Link>
        ) : (
          <Link href={`/rival/armar?fijo=${summary.id}`} className="rs-cta">
            Armar próximo partido
          </Link>
        )}
      </div>

      {/* Se montan al abrir: cada apertura arranca de los datos de ahora. */}
      {settingsOpen ? (
        <SettingsSheet
          summary={summary}
          onClose={() => setSettingsOpen(false)}
          renameAction={props.renameAction}
          setSlotAction={props.setSlotAction}
          leaveAction={props.leaveAction}
        />
      ) : null}
      {member ? (
        <MemberSheet
          fijoId={summary.id}
          member={member}
          onClose={() => setMember(null)}
          setAdminAction={props.setAdminAction}
          removeAction={props.removeAction}
          canManage={summary.isAdmin}
          safety={props.safety}
        />
      ) : null}
      {naming && props.safety ? (
        <NameReportSheet
          options={[
            {
              label: 'Denunciar el nombre',
              name: summary.name,
              target: { kind: 'fijo', ref: summary.id, code: null },
            },
          ]}
          safety={props.safety}
          onClose={() => setNaming(false)}
        />
      ) : null}
    </main>
  )
}
