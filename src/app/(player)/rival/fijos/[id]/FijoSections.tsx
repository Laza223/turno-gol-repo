'use client'

import { FireIcon } from '@phosphor-icons/react/ssr'
import Link from 'next/link'
import { useState } from 'react'
import { goalsTable, historyDate, historyNote } from '@/modules/rival/fijo-display'
import type { FijoHistoryRow, FijoMember, FijoTableRow } from '@/modules/rival/fijo.types'
import { initialOf } from '@/modules/rival/matchday-display'

/** La tabla del grupo (maquetas 1B y 1C): General, y Goles solo si se cargó algún goleador. */
export function FijoTable({ rows }: { rows: FijoTableRow[] }) {
  const [view, setView] = useState<'general' | 'goals'>('general')
  const scorers = goalsTable(rows)
  const goals = view === 'goals' && scorers.length > 0
  const shown = goals ? scorers : rows
  const widths = goals ? [36, null, 64, 48] : [36, null, 48, 34, 34, 74]
  return (
    <>
      {scorers.length > 0 ? (
        <div className="rs-table-switch">
          <div className="rs-seg" role="group" aria-label="Qué tabla ver">
            <button type="button" aria-pressed={!goals} onClick={() => setView('general')}>
              General
            </button>
            <button type="button" aria-pressed={goals} onClick={() => setView('goals')}>
              Goles
            </button>
          </div>
        </div>
      ) : null}
      <table className="rs-table">
        <caption className="sr-only">{goals ? 'Goles del grupo' : 'Tabla del grupo'}</caption>
        <colgroup>
          {widths.map((width, i) => (
            <col key={i} {...(width ? { style: { width } } : {})} />
          ))}
        </colgroup>
        <thead>
          <tr>
            <th scope="col">
              <span className="sr-only">Puesto</span>
            </th>
            <th scope="col">Jugador</th>
            {goals ? (
              <>
                <th scope="col">Goles</th>
                <th scope="col">PJ</th>
              </>
            ) : (
              <>
                <th scope="col">Pts</th>
                <th scope="col">PJ</th>
                <th scope="col">Vic</th>
                <th scope="col">Seguidas</th>
              </>
            )}
          </tr>
        </thead>
        <tbody>
          {shown.map((r, i) => (
            // El apodo puede repetirse: la fila se identifica por su puesto.
            <tr key={`${i}-${r.nickname}`} data-me={r.isMe}>
              <td className="rs-num">{i + 1}</td>
              <th scope="row">
                {r.nickname}
                {r.isMe ? <span>Vos</span> : null}
              </th>
              {goals ? (
                <>
                  <td className="rs-big">{r.goals}</td>
                  <td>{r.played}</td>
                </>
              ) : (
                <>
                  <td className="rs-big">{r.points}</td>
                  <td>{r.played}</td>
                  <td>{r.wins}</td>
                  <td className="rs-streak">
                    {r.streak >= 2 ? (
                      <>
                        <FireIcon weight="fill" className="inline size-3.5" aria-hidden="true" />{' '}
                        {r.streak}
                      </>
                    ) : null}
                  </td>
                </>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      {goals ? null : (
        <p className="rs-hint">
          Ganar suma 3 puntos y empatar 1. Seguidas: las fechas al hilo que jugó. Cuentan los
          últimos 12 meses.
        </p>
      )}
    </>
  )
}

/** Las fechas jugadas (maqueta 1E). Cada una abre su partido. */
export function FijoHistory({ rows, now }: { rows: FijoHistoryRow[]; now: Date }) {
  if (rows.length === 0) {
    return (
      <div className="rs-empty">
        <p>Todavía no se jugó ninguna fecha. Cuando jueguen, queda acá.</p>
      </div>
    )
  }
  return (
    <>
      {rows.some((r) => r.score) ? (
        <p className="rs-hint rs-score-key">
          <i className="rs-ring rs-ring--white" aria-hidden="true" /> Sin pechera
          <i className="rs-ring rs-ring--bib" aria-hidden="true" /> Con pechera
        </p>
      ) : null}
      <ul>
        {rows.map((r) => {
          const note = historyNote(r, now)
          const href = `/rival/p/${r.code}`
          const date = historyDate(r.startsAt)
          return (
            <li key={r.code} className="rs-line-row">
              <Link href={href}>
                <b>{date}</b>
                {note ? <small data-tone={note.tone}>{note.text}</small> : null}
              </Link>
              {r.score ? (
                <span className="rs-line-score">
                  <span className="sr-only">Sin pechera </span>
                  {r.score.white}
                  <i aria-hidden="true">–</i>
                  <span className="sr-only">, con pechera </span>
                  <em>{r.score.bib}</em>
                </span>
              ) : r.canLoad ? (
                <Link
                  href={href}
                  className="rs-ghost rs-ghost--green"
                  aria-label={`Cargar el resultado del ${date}`}
                >
                  Cargar
                </Link>
              ) : (
                <span aria-hidden="true">›</span>
              )}
            </li>
          )
        })}
      </ul>
    </>
  )
}

/** El plantel (maqueta 1F). Los "···" sobre los demás: para un admin o para bloquear y denunciar. */
export function FijoRoster({
  members,
  hasMenu,
  onMenu,
  inviteHref,
  hasNext,
}: {
  members: FijoMember[]
  hasMenu: boolean
  onMenu: (member: FijoMember) => void
  /** El próximo partido, con la hoja de pasar el link abierta; sin fecha, armarla. */
  inviteHref: string
  hasNext: boolean
}) {
  return (
    <>
      <ul>
        {members.map((m) => {
          const tags = [m.isMe ? 'Vos' : null, m.isAdmin ? 'Admin' : null].filter(Boolean)
          return (
            <li key={m.memberId} className="rs-member">
              <span className="rs-avatar" aria-hidden="true">
                {m.avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element -- foto chica ya recortada en R2
                  <img src={m.avatarUrl} alt="" />
                ) : (
                  initialOf(m.nickname)
                )}
              </span>
              <b>
                {m.nickname}
                {tags.length > 0 ? <small>{tags.join(' · ')}</small> : null}
              </b>
              {hasMenu && !m.isMe ? (
                <button
                  type="button"
                  className="rs-icon-btn"
                  aria-label={`Opciones de ${m.nickname}`}
                  onClick={() => onMenu(m)}
                >
                  <span aria-hidden="true">···</span>
                </button>
              ) : null}
            </li>
          )
        })}
      </ul>
      <p className="rs-hint">
        Para sumar a alguien, pasale el link de la próxima fecha. Entra al grupo cuando toca «Voy».
      </p>
      {hasNext ? (
        <Link href={inviteHref} className="rs-ghost mt-3 w-full">
          Pasar el link
        </Link>
      ) : null}
    </>
  )
}
