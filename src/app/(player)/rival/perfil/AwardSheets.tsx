'use client'

import { CheckIcon } from '@phosphor-icons/react/ssr'
import Link from 'next/link'
import { useState } from 'react'
import {
  CARD_FACES,
  CARD_FRAMES,
  cardArt,
  FACE_INFO,
  FRAME_INFO,
  matchesText,
  type CardFace,
} from '@/modules/rival/card-awards'
import type { CardAlbum } from '@/modules/rival/card.types'
import type { SetCardFaceAction } from '../matchday-actions'
import { SheetError, useSheetAction } from '../stadium/sheet-action'
import { StadiumSheet } from '../stadium/StadiumSheet'
import { Art } from './CardFace'

/** "Tu marco" (maqueta 2B). */
export function FrameSheet({ album, onClose }: { album: CardAlbum; onClose: () => void }) {
  const mine = album.frame ? CARD_FRAMES.indexOf(album.frame) : -1
  return (
    <StadiumSheet
      open
      onOpenChange={(o) => !o && onClose()}
      title="Tu marco"
      description="Suma cada partido con turno reservado en el que fuiste titular, no solo los del último año. Si nadie carga el resultado, aparece a los 2 días. El marco que ganaste no se pierde."
    >
      <ul className="rk-frames">
        {CARD_FRAMES.map((f, i) => {
          const missing = Math.max(FRAME_INFO[f].at - album.progress.played, 1)
          return (
            <li
              key={f}
              data-state={i === mine ? 'mine' : i < mine ? 'won' : 'locked'}
              aria-current={i === mine ? 'true' : undefined}
            >
              <Art src={cardArt.mini(f)} />
              <div>
                <b>{FRAME_INFO[f].name}</b>
                <small>{matchesText(FRAME_INFO[f].at)}</small>
              </div>
              <span>
                {i === mine
                  ? 'El tuyo'
                  : i < mine
                    ? 'Ganado'
                    : `${missing === 1 ? 'Falta' : 'Faltan'} ${missing}`}
              </span>
            </li>
          )
        })}
      </ul>
    </StadiumSheet>
  )
}

/** "Elegí tu cara" (maqueta 2D). La cara dibujada le gana a la foto. */
export function FaceSheet({
  current,
  hasPhoto,
  onClose,
  onSaved,
  setFaceAction,
}: {
  current: CardFace | null
  hasPhoto: boolean
  onClose: () => void
  onSaved: () => void
  setFaceAction: SetCardFaceAction
}) {
  const [face, setFace] = useState<CardFace | null>(current)
  const { error, pending, run } = useSheetAction()
  const save = (value: CardFace | null) => run(() => setFaceAction(value), onSaved)
  return (
    <StadiumSheet
      open
      onOpenChange={(o) => !o && onClose()}
      title="Elegí tu cara"
      description="Si no querés usar una foto tuya, elegí una dibujada. Sale solo en tu Carta."
    >
      <div className="rk-faces" role="group" aria-label="Caras dibujadas">
        {CARD_FACES.map((f) => {
          const [from, to] = FACE_INFO[f].bg
          return (
            <button
              key={f}
              type="button"
              aria-pressed={face === f}
              aria-label={FACE_INFO[f].label}
              style={{ background: `linear-gradient(135deg, ${from}, ${to})` }}
              onClick={() => setFace(f)}
            >
              <Art src={cardArt.face(f)} />
              {face === f ? <CheckIcon weight="bold" aria-hidden="true" /> : null}
            </button>
          )
        })}
      </div>
      <SheetError error={error} />
      <div className="rs-stack">
        <button
          type="button"
          className="rs-cta"
          disabled={pending || face === null}
          aria-busy={pending}
          onClick={() => save(face)}
        >
          {pending ? 'Guardando…' : 'Usar esta cara'}
        </button>
        {hasPhoto ? (
          current ? (
            <button
              type="button"
              className="rs-ghost"
              disabled={pending}
              onClick={() => save(null)}
            >
              Usar mi foto
            </button>
          ) : (
            <Link href="/configuracion#foto" className="rs-ghost">
              Cambiar mi foto
            </Link>
          )
        ) : (
          <>
            {current ? (
              <button
                type="button"
                className="rs-ghost"
                disabled={pending}
                onClick={() => save(null)}
              >
                Volver a mi inicial
              </button>
            ) : null}
            <Link href="/configuracion#foto" className="rs-ghost">
              Subir una foto
            </Link>
          </>
        )}
      </div>
    </StadiumSheet>
  )
}
