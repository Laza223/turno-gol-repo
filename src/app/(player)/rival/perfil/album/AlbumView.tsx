'use client'

import { CheckIcon } from '@phosphor-icons/react/ssr'
import Link from 'next/link'
import { useState } from 'react'
import {
  BADGE_INFO,
  badgeText,
  CARD_BADGES,
  cardArt,
  MAX_PINNED,
  type CardBadge,
} from '@/modules/rival/card-awards'
import type { CardAlbum } from '@/modules/rival/card.types'
import type { PinBadgesAction } from '../../matchday-actions'
import { SheetError, useSheetAction } from '../../stadium/sheet-action'
import { Art } from '../CardFace'
import '../carta.css'

/** "Tu álbum" (maqueta 2C). Tocar uno ganado lo pone o lo saca de la Carta: se guarda en el momento. */
export function AlbumView({ album, pinAction }: { album: CardAlbum; pinAction: PinBadgesAction }) {
  const [pinned, setPinned] = useState(album.pinned)
  const [full, setFull] = useState(false)
  const { error, pending, run } = useSheetAction()

  const toggle = (badge: CardBadge) => {
    // Sin `disabled` mientras guarda: el foco del teclado se perdería.
    if (pending) return
    const on = pinned.includes(badge)
    if (!on && pinned.length >= MAX_PINNED) {
      setFull(true)
      return
    }
    const before = pinned
    const next = on ? pinned.filter((b) => b !== badge) : [...pinned, badge]
    setFull(false)
    setPinned(next)
    run(
      async () => {
        try {
          const res = await pinAction(next)
          if (!res.success) setPinned(before)
          return res
        } catch (err) {
          setPinned(before)
          throw err
        }
      },
      () => {},
    )
  }

  return (
    <main className="rs-screen">
      <header className="rs-top">
        <Link href="/rival/perfil" className="rs-icon-btn" aria-label="Volver a tu Carta">
          <span aria-hidden="true">←</span>
        </Link>
        <h1 className="rs-brand mr-auto ml-3">Tu álbum</h1>
        <p className="rk-count">
          {album.badges.length} de {CARD_BADGES.length}
        </p>
      </header>
      <p className="rs-note text-left">
        {album.badges.length > 0
          ? `Tocá uno ganado para ponerlo en tu Carta. Entran ${MAX_PINNED}.`
          : 'Se ganan jugando partidos con turno reservado.'}
      </p>
      <div className="rk-album-error">
        <SheetError
          error={full ? `Ya llevás ${MAX_PINNED}. Tocá uno de esos para sacarlo.` : error}
        />
      </div>
      <ul className="rk-album" aria-busy={pending}>
        {CARD_BADGES.map((b) => {
          const won = album.badges.includes(b)
          const { text, going } = badgeText(b, won, album.progress)
          const on = pinned.includes(b)
          const body = (
            <>
              <span className="rk-medal">
                <Art src={cardArt.badge(b, won)} />
                {on ? <CheckIcon size={13} weight="bold" aria-hidden="true" /> : null}
              </span>
              <b>{BADGE_INFO[b].name}</b>
              <small data-going={going ? '' : undefined}>{text}</small>
            </>
          )
          return (
            <li key={b} data-won={won ? '' : undefined}>
              {won ? (
                <button
                  type="button"
                  aria-pressed={on}
                  aria-disabled={pending}
                  onClick={() => toggle(b)}
                >
                  {body}
                </button>
              ) : (
                <div>{body}</div>
              )}
            </li>
          )
        })}
      </ul>
    </main>
  )
}
