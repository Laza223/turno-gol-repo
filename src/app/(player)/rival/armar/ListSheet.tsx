'use client'

import { useId, useMemo, useState } from 'react'
import { fitList, indexOfMe, parseMatchList, type ListPlayer } from '@/modules/rival/match-list'
import { StadiumSheet } from '../stadium/StadiumSheet'
import { GloveIcon } from './ArmarPitch'

/** Lo que la persona cambió a mano sobre un nombre encontrado. */
type Edit = { out?: boolean; glove?: boolean }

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

  const summary =
    rows.length === 0
      ? text.trim()
        ? 'No encontramos nombres. Probá con uno por renglón.'
        : null
      : `${rows.length === 1 ? 'Encontramos 1 nombre' : `Encontramos ${rows.length} nombres`}${
          me !== -1 ? ', sin contarte a vos' : ''
        }. ${
          gloves === 0
            ? 'Tocá un nombre para sacarlo.'
            : 'Tocá el guante si alguno ataja, o el nombre para sacarlo.'
        }`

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
            rows={6}
            maxLength={4000}
            placeholder={
              gloves === 0 ? '1. Fede\n2. Juanma\n3. Tomi' : '1. Fede 🧤\n2. Juanma\n3. Tomi'
            }
            autoComplete="off"
            spellCheck={false}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </div>
        <p className="rs-hint" role="status">
          {summary}
        </p>
        {rows.length > 0 ? (
          <ul className="ra-names" aria-label="Los de la lista">
            {rows.map((r) => {
              const enters = enteringKeys.get(r.key)
              const keeper = enters?.goalkeeper === true
              return (
                <li key={r.key} data-in={enters ? 'true' : 'false'}>
                  <button
                    type="button"
                    aria-pressed={!r.out}
                    aria-label={`${r.name}, juega`}
                    onClick={() => change(r.key, { out: !r.out })}
                  >
                    {r.name}
                  </button>
                  {gloves === 0 ? null : (
                    <button
                      type="button"
                      className="ra-glove"
                      aria-pressed={keeper}
                      aria-label={`${r.name}, ataja`}
                      disabled={!enters || (!keeper && glovesUsed >= gloves)}
                      onClick={() => change(r.key, { glove: !keeper })}
                    >
                      <GloveIcon />
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
        ) : null}
        {left > 0 ? (
          <p className="rs-amber">
            {room === 1 ? 'Entra 1.' : `Entran ${room}.`}{' '}
            {left === 1 ? 'Quedó 1 afuera.' : `Quedaron ${left} afuera.`} Podés sumar lugares en la
            cancha o sacar a alguno.
          </p>
        ) : null}
        <button
          type="button"
          className="rs-cta"
          disabled={entering.length === 0}
          onClick={() => {
            onConfirm(
              all
                .filter((r) => r.me || !r.out)
                .map(({ name, goalkeeper }) => ({ name, goalkeeper })),
            )
            onOpenChange(false)
          }}
        >
          {entering.length === 0
            ? 'Sumarlos'
            : entering.length === 1
              ? 'Sumar a 1'
              : `Sumar a los ${entering.length}`}
        </button>
        {hasList ? (
          <button
            type="button"
            className="rs-ghost rs-ghost--danger"
            onClick={() => {
              setText('')
              setEdits({})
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
      </div>
    </StadiumSheet>
  )
}
