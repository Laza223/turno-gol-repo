'use client'

import { useId, useState } from 'react'
import { downloadImage } from '@/app/(admin)/grilla/_components/story-share'
import { cn } from '@/lib/utils'
import { POSITION_LABEL } from '@/modules/rival/card-display'
import { PROFILE_POSITIONS, type ProfilePosition } from '@/modules/rival/matchday.schema'
import type { EditCardAction } from '../matchday-actions'
import { SheetError, useSheetAction } from '../stadium/sheet-action'
import { StadiumSheet } from '../stadium/StadiumSheet'
import { useShareImages } from '../stadium/use-share-images'

const NICKNAME_MAX = 18

/** "Qué cuenta" (maqueta 1D). */
export function WhatCountsSheet({ onClose }: { onClose: () => void }) {
  return (
    <StadiumSheet
      open
      onOpenChange={(o) => !o && onClose()}
      title="Qué cuenta"
      description="Los partidos de los últimos 12 meses que jugaste de titular, con turno reservado en un complejo que usa TurnoGol."
    >
      <dl className="rk-rules">
        <div>
          <dt>Ganados</dt>
          <dd>Con equipos y marcador cargados</dd>
        </div>
        <div>
          <dt>Figura</dt>
          <dd>Cuando te eligen en el resultado</dd>
        </div>
        <div>
          <dt>Semanas</dt>
          <dd>Seguidas, con al menos un partido</dd>
        </div>
      </dl>
      <p className="rs-note text-left">Entre clubes, cuenta solo el resultado oficial.</p>
      <div className="rs-stack">
        <button type="button" className="rs-ghost" onClick={onClose}>
          Listo
        </button>
      </div>
    </StadiumSheet>
  )
}

/** "Editar tu Carta" (maqueta 1E): apodo y puesto. */
export function EditCardSheet({
  nickname: initialNickname,
  position: initialPosition,
  onClose,
  onSaved,
  onQuestionnaire,
  editAction,
}: {
  nickname: string
  position: ProfilePosition | null
  onClose: () => void
  onSaved: () => void
  /** Solo para quien no contestó las preguntas de Armar equipos. */
  onQuestionnaire: (() => void) | null
  editAction: EditCardAction
}) {
  const id = useId()
  const [nickname, setNickname] = useState(initialNickname)
  const [position, setPosition] = useState(initialPosition)
  const { error, pending, run } = useSheetAction()
  return (
    <StadiumSheet open onOpenChange={(o) => !o && onClose()} title="Editar tu Carta">
      <form
        className="rs-stack"
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          run(() => editAction({ nickname, position }), onSaved)
        }}
      >
        <div className="rs-field">
          <div className="flex items-baseline justify-between">
            <label htmlFor={id}>Apodo</label>
            <span className="rs-label" aria-hidden="true">
              {nickname.length}/{NICKNAME_MAX}
            </span>
          </div>
          <input
            id={id}
            className="rs-input"
            value={nickname}
            maxLength={NICKNAME_MAX}
            autoComplete="nickname"
            onChange={(e) => setNickname(e.target.value)}
          />
        </div>
        <div className="rs-field">
          <span id={`${id}-pos`} className="rs-label">
            Puesto
          </span>
          <div className="rs-chips" role="group" aria-labelledby={`${id}-pos`}>
            {PROFILE_POSITIONS.map((p) => (
              <button
                key={p}
                type="button"
                className="rs-pill"
                aria-pressed={position === p}
                onClick={() => setPosition(p)}
              >
                {POSITION_LABEL[p]}
              </button>
            ))}
          </div>
        </div>
        <p className="rs-note text-left">Tu foto se cambia desde Cuenta.</p>
        <SheetError error={error} />
        <button type="submit" className="rs-cta" disabled={pending} aria-busy={pending}>
          {pending ? 'Guardando…' : 'Guardar'}
        </button>
        {onQuestionnaire ? (
          <button type="button" className="rs-link self-center" onClick={onQuestionnaire}>
            Contestar las preguntas para armar equipos
          </button>
        ) : null}
      </form>
    </StadiumSheet>
  )
}

const SOLO = { path: '/api/player/rival/carta/solo', fileName: 'mi-carta-rival.png' }
const WITH_PHOTO = { path: '/api/player/rival/carta/foto', fileName: 'mi-carta-rival-foto.png' }

/**
 * "Compartir tu Carta" (maqueta 1F). Arranca con la foto si hay una, y se puede apagar. La vista
 * previa es el mismo archivo que se comparte. Sin foto cargada no hay interruptor.
 */
export function ShareCardSheet({ hasPhoto, onClose }: { hasPhoto: boolean; onClose: () => void }) {
  const [withPhoto, setWithPhoto] = useState(hasPhoto)
  const { images, share, shareError } = useShareImages(hasPhoto ? [WITH_PHOTO, SOLO] : [SOLO])
  const image = images[(withPhoto ? WITH_PHOTO : SOLO).path]
  const photoMissing = withPhoto && image?.ok && image.headers.get('X-Rival-Photo') === 'missing'
  const canShare = image?.ok === true && image.canShare
  return (
    <StadiumSheet open onOpenChange={(o) => !o && onClose()} title="Compartir tu Carta">
      <div className={cn('rs-card-preview rk-preview', !image?.ok && 'rs-card-preview--empty')}>
        {image?.ok ? (
          // eslint-disable-next-line @next/next/no-img-element -- blob local, no pasa por next/image
          <img
            src={image.url}
            alt={
              withPhoto && !photoMissing
                ? 'Imagen de tu Carta con tu foto'
                : 'Imagen de tu Carta con tu inicial'
            }
          />
        ) : (
          <p className="rs-note" role="status">
            {image ? image.message : 'Armando la imagen…'}
          </p>
        )}
      </div>
      {hasPhoto ? (
        <button
          type="button"
          role="switch"
          aria-checked={withPhoto}
          className="rk-switch"
          onClick={() => setWithPhoto(!withPhoto)}
        >
          <span>
            <b>Con mi foto</b>
            <small>La imagen la ve quien la reciba</small>
          </span>
          <i aria-hidden="true" />
        </button>
      ) : (
        <p className="rs-note mt-3">La imagen la ve quien la reciba.</p>
      )}
      {photoMissing ? (
        <p role="status" className="rs-note">
          No pudimos cargar tu foto. La imagen sale con tu inicial.
        </p>
      ) : null}
      <SheetError error={shareError} />
      <div className="rs-stack">
        {canShare ? (
          <button type="button" className="rs-cta" onClick={() => void share(image)}>
            Compartir en WhatsApp/IG
          </button>
        ) : null}
        {/* Sin menú de compartir (la compu), o si falló: el mismo archivo, para bajarlo. */}
        {!canShare || shareError ? (
          <button
            type="button"
            className={canShare ? 'rs-ghost' : 'rs-cta'}
            disabled={!image?.ok}
            onClick={() => image?.ok && downloadImage(image.url, image.file.name)}
          >
            Descargar imagen
          </button>
        ) : null}
      </div>
    </StadiumSheet>
  )
}
