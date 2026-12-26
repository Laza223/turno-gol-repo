'use client'

import { useId, useMemo, useState } from 'react'
import { fitList, indexOfMe, parseMatchList, type ListPlayer } from '@/modules/rival/match-list'
import { StadiumSheet } from '../stadium/StadiumSheet'
import { GloveIcon } from './ArmarPitch'

/** Lo que la persona cambió a mano sobre un nombre encontrado. */
type Edit = { out?: boolean; glove?: boolean }

/** El mensaje pegado, leído, con lo que la persona cambió a mano y cuántos entran. */
function useReadList({
  room,
  gloves,
  myName,
  playing,
}: {
  room: number
  gloves: number
  myName: string
  playing: boolean
}) {
  const [text, setText] = useState('')
  const [edits, setEdits] = useState<Record<string, Edit>>({})

  const found = useMemo(() => parseMatchList(text), [text])
  const me = playing ? indexOfMe(found, myName) : -1

  // Cada nombre con su clave estable (el orden puede cambiar al seguir escribiendo).
  const seen = new Map<string, number>()
  const all = found.map((p, i) => {
    const n = seen.get(p.name) ?? 0
    seen.set(p.name, n + 1)
    const key = `${p.name}#${n}`
    const edit = edits[key] ?? {}
    return {
      key,
      name: p.name,
      me: i === me,
      out: edit.out === true,
      goalkeeper: edit.glove ?? p.goalkeeper,
    }
  })
  const rows = all.filter((r) => !r.me)
  const chosen = rows.filter((r) => !r.out)
  const entering = fitList(chosen, room, gloves)
  const enteringKeys = new Map(chosen.slice(0, room).map((r, i) => [r.key, entering[i]!]))
  const left = chosen.length - entering.length
  const glovesUsed = entering.filter((p) => p.goalkeeper).length

  const change = (key: string, edit: Edit) =>
    setEdits((prev) => ({ ...prev, [key]: { ...prev[key], ...edit } }))

  return {
    text,
    setText,
    rows,
    entering,
    enteringKeys,
    left,
    glovesFull: glovesUsed >= gloves,
    countsMe: me !== -1,
    change,
    /** Los marcados, también yo: la pantalla recorta con el cupo. */
    picked: all
      .filter((r) => r.me || !r.out)
      .map(({ name, goalkeeper }): ListPlayer => ({ name, goalkeeper })),
    clear: () => {
      setText('')
      setEdits({})
    },
  }
}

type ReadList = ReturnType<typeof useReadList>

/** Cuántos encontramos y qué se toca; `null` si todavía no pegó nada. */
function summaryOf({ rows, text, countsMe }: ReadList, gloves: number): string | null {
  if (rows.length === 0) {
    return text.trim() ? 'No encontramos nombres. Probá con uno por renglón.' : null
  }
  const found = rows.length === 1 ? 'Encontramos 1 nombre' : `Encontramos ${rows.length} nombres`
  const how =
    gloves === 0
      ? 'Tocá un nombre para sacarlo.'
      : 'Tocá el guante si alguno ataja, o el nombre para sacarlo.'
  return `${found}${countsMe ? ', sin contarte a vos' : ''}. ${how}`
}

function addLabel(count: number): string {
  if (count === 0) return 'Sumarlos'
  return count === 1 ? 'Sumar a 1' : `Sumar a los ${count}`
}

/** Un botón por nombre (juega o no) y, si hay arqueros, su guante. */
function ListNames({ list, withGloves }: { list: ReadList; withGloves: boolean }) {
  return (
    <ul className="ra-names" aria-label="Los de la lista">
      {list.rows.map((r) => {
        const enters = list.enteringKeys.get(r.key)
        const keeper = enters?.goalkeeper === true
        return (
          // Marcado pero sin lugar no es lo mismo que sacado: se ve distinto y se dice.
          <li key={r.key} data-in={enters ? 'true' : 'false'} data-over={!enters && !r.out}>
            <button
              type="button"
              aria-pressed={!r.out}
              aria-label={!enters && !r.out ? `${r.name} No entra` : `${r.name}, juega`}
              onClick={() => list.change(r.key, { out: !r.out })}
            >
              {r.name}
              {!enters && !r.out ? <small> No entra</small> : null}
            </button>
            {!withGloves ? null : (
              <button
                type="button"
                className="ra-glove"
                aria-pressed={keeper}
                aria-label={`${r.name}, ataja`}
                disabled={!enters || (!keeper && list.glovesFull)}
                onClick={() => list.change(r.key, { glove: !keeper })}
              >
                <GloveIcon />
              </button>
            )}
          </li>
        )
      })}
    </ul>
  )
}

/**
 * "Pegá la lista": el mensaje del grupo tal cual. Se lee acá, en el teléfono; de la hoja salen solo
 * los nombres que quedaron marcados.
 */
export function ListSheet({
  open,
  onOpenChange,
  room,
  gloves,
  myName,
  playing,
  hasList,
  onConfirm,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Lugares libres, sin contar el mío. */
  room: number
  /** Arcos libres. 0 = rotan el arco: no se marca quién ataja. */
  gloves: number
  myName: string
  /** Si juego, mi nombre en la lista no se suma dos veces. */
  playing: boolean
  /** Ya hay una lista en la cancha: se puede sacar entera. */
  hasList: boolean
  /** Todos los elegidos, también yo y los que hoy no entran: la pantalla recorta con el cupo. */
  onConfirm: (players: ListPlayer[]) => void
}) {
  const ids = useId()
  const list = useReadList({ room, gloves, myName, playing })
  const { rows, entering, left } = list

  return (
    <StadiumSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Pegá la lista"
      description="Copiá el mensaje del grupo tal cual. Nos quedamos solo con los nombres."
    >
      <div className="rs-stack">
        <div>
          <label htmlFor={`${ids}-text`} className="sr-only">
            La lista de WhatsApp
          </label>
          <textarea
            id={`${ids}-text`}
            className="rs-input ra-text"
            // Ya leída, el cuadro deja lugar a los nombres.
            rows={rows.length > 0 ? 3 : 6}
            maxLength={4000}
            placeholder={
              gloves === 0 ? '1. Fede\n2. Juanma\n3. Tomi' : '1. Fede 🧤\n2. Juanma\n3. Tomi'
            }
            autoComplete="off"
            spellCheck={false}
            value={list.text}
            onChange={(e) => list.setText(e.target.value)}
          />
        </div>
        <p className="rs-hint" role="status">
          {summaryOf(list, gloves)}
        </p>
        {rows.length > 0 ? <ListNames list={list} withGloves={gloves > 0} /> : null}
        {left > 0 ? (
          <p className="rs-amber">
            {room === 1 ? 'Entra 1.' : `Entran ${room}.`}{' '}
            {left === 1 ? 'Quedó 1 afuera.' : `Quedaron ${left} afuera.`} Podés sumar lugares en la
            cancha o sacar a alguno.
          </p>
        ) : null}
        {hasList ? (
          <button
            type="button"
            className="rs-ghost rs-ghost--danger"
            onClick={() => {
              list.clear()
              onConfirm([])
              onOpenChange(false)
            }}
          >
            Sacar la lista
          </button>
        ) : null}
        <p className="rs-legal">
          Al sumarlos confirmás que son mayores de 18 y que les avisaste. Si alguno no quiere
          figurar, <a href="mailto:privacidad@turnogol.app">escribinos</a> y lo sacamos.
        </p>
        {/* Fijo abajo: con once nombres, el botón quedaba fuera de la hoja. */}
        <div className="rs-sheet-foot">
          <button
            type="button"
            className="rs-cta"
            disabled={entering.length === 0}
            onClick={() => {
              onConfirm(list.picked)
              onOpenChange(false)
            }}
          >
            {addLabel(entering.length)}
          </button>
        </div>
      </div>
    </StadiumSheet>
  )
}
