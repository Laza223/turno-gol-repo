'use client'

import { CaretRightIcon } from '@phosphor-icons/react/ssr'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import {
  CARD_BADGES,
  cardArt,
  BADGE_INFO,
  frameProgressText,
  nextFrame,
  type CardBadge,
} from '@/modules/rival/card-awards'
import type { CardAlbum, PlayerCard } from '@/modules/rival/card.types'
import { ProfileSheet } from '../cancha/[code]/matchday/ProfileSheet'
import type {
  AcceptCardAction,
  CardSeenAction,
  EditCardAction,
  SetCardFaceAction,
  SetProfileAction,
} from '../matchday-actions'
import type { ChooseNewNicknameAction } from '../safety-actions'
import { NicknameRemovedPrompt } from '../stadium/NicknameRemovedPrompt'
import { NicknameSheet } from '../stadium/NicknameSheet'
import { RivalLogo } from '../stadium/RivalLogo'
import { TermsPrompt } from '../stadium/TermsPrompt'
import { FaceSheet, FrameSheet } from './AwardSheets'
import { Art, CardFlip } from './CardFace'
import { EditCardSheet, ShareCardSheet, WhatCountsSheet } from './CardSheets'
import { FrameMoment } from './FrameMoment'

type Sheet = 'counts' | 'edit' | 'share' | 'questions' | 'terms' | 'rename' | 'frame' | 'face'

const EMPTY = {
  position: null,
  photoUrl: null,
  club: null,
  played: 0,
  wins: 0,
  goals: 0,
  figuras: 0,
  weeks: 0,
  album: {
    face: null,
    pinned: [],
    badges: [],
    frame: null,
    newFrame: null,
    progress: { played: 0, goals: 0, organized: 0, venues: 0, winRun: 0, clubGames: 0 },
  },
} satisfies Partial<PlayerCard>

/** Los 5 del Perfil: los últimos ganados que no lleva en la Carta y, si sobra lugar, los que siguen. */
function stripBadges(album: CardAlbum): { badge: CardBadge; won: boolean }[] {
  const pinned = new Set(album.pinned)
  const earned = new Set(album.badges)
  const won = [
    ...album.badges.filter((b) => !pinned.has(b)),
    ...album.badges.filter((b) => pinned.has(b)),
  ]
  const locked = CARD_BADGES.filter((b) => !earned.has(b))
  const shown = Math.max(3, 5 - locked.length)
  return [
    ...won.slice(0, shown).map((badge) => ({ badge, won: true })),
    ...locked.map((badge) => ({ badge, won: false })),
  ].slice(0, 5)
}

/** Tu Carta (maquetas 1A a 1F). La ve solo su dueño. */
export function PerfilView({
  card,
  nicknameDefault,
  outdatedTerms,
  canArm: listed,
  suspended = false,
  acceptCardAction,
  editCardAction,
  setProfileAction,
  setFaceAction,
  seenAction,
  chooseNicknameAction,
}: {
  setFaceAction: SetCardFaceAction
  seenAction: CardSeenAction
  /** Solo si TurnoGol le sacó el apodo: se le pide otro. */
  chooseNicknameAction?: ChooseNewNicknameAction | undefined
  /** `null` = está en la lista y todavía no eligió apodo. */
  card: PlayerCard | null
  nicknameDefault: string
  /** Aceptó reglas viejas: mira su Carta, pero para editar o compartir primero acepta las nuevas. */
  outdatedTerms: boolean
  /** Está en la lista: puede armar un partido. */
  canArm: boolean
  /** Suspendido en RIVAL: no puede armar, así que se le ofrece reservar. */
  suspended?: boolean
  acceptCardAction: AcceptCardAction
  editCardAction: EditCardAction
  setProfileAction: SetProfileAction
}) {
  const router = useRouter()
  const canArm = listed && !suspended
  // Lo que hay que resolver antes de editar o compartir. Elegir apodo ya acepta las reglas.
  const gate: Sheet | null = chooseNicknameAction ? 'rename' : outdatedTerms ? 'terms' : null
  const [sheet, setSheet] = useState<Sheet | null>(gate)
  const [thenEdit, setThenEdit] = useState(false)
  const [flipped, setFlipped] = useState(false)
  const [celebrated, setCelebrated] = useState(false)
  const close = () => setSheet(null)
  const openGuarded = (s: Sheet) => setSheet(gate ?? s)
  // Fuera de la transición de la action: si la hoja se cierra y la pantalla se refresca en el mismo
  // golpe, corre una transición de vista que en WebKit tiró abajo la pestaña.
  const done = () => {
    setTimeout(() => {
      close()
      router.refresh()
    }, 0)
  }

  // El festejo del marco, una sola vez y cuando no hay algo antes para resolver.
  const newFrame = gate || celebrated ? null : (card?.album.newFrame ?? null)
  const celebrate = (next: Sheet | null) => {
    setCelebrated(true)
    setSheet(next)
    // Si no se pudo anotar, se vuelve a ver la próxima vez: no hay nada que decirle.
    void seenAction().catch(() => undefined)
  }

  // Eligió el apodo recién: cuando llega su carta, sigue el puesto. En un efecto y no junto con el
  // refresco, por lo mismo que `done`.
  const hasCard = card !== null
  useEffect(() => {
    if (!hasCard || !thenEdit) return
    const t = setTimeout(() => {
      setThenEdit(false)
      setSheet('edit')
    }, 0)
    return () => clearTimeout(t)
  }, [hasCard, thenEdit])

  // Sin cara ni foto, elegirla va arriba: abajo de todo no se encontraba.
  const faceless = card !== null && card.album.face === null && card.photoUrl === null

  return (
    <main className="rs-screen">
      <header className="rs-top">
        <RivalLogo />
        <Link href="/configuracion" className="rs-ghost">
          Cuenta
        </Link>
      </header>
      <h1 className="sr-only">Tu Carta</h1>

      <CardFlip
        card={card ?? { ...EMPTY, nickname: nicknameDefault }}
        flipped={flipped}
        onFlip={() => setFlipped(!flipped)}
      />
      <p className="rk-caption">
        {flipped ? (
          <>
            Últimos 12 meses ·{' '}
            <button type="button" className="rs-link" onClick={() => setSheet('counts')}>
              Qué cuenta
            </button>
          </>
        ) : (
          'Tocá la carta para ver tus números'
        )}
      </p>

      {card && card.played > 0 ? (
        <button type="button" className="rs-cta w-full" onClick={() => openGuarded('share')}>
          Compartir mi Carta
        </button>
      ) : (
        <Link href={canArm ? '/rival/armar' : '/explorar'} className="rs-cta w-full">
          {canArm ? 'Armar partido' : 'Reservar cancha'}
        </Link>
      )}
      {faceless ? (
        <button type="button" className="rk-row" onClick={() => openGuarded('face')}>
          Elegir tu cara
          <CaretRightIcon size={18} aria-hidden="true" />
        </button>
      ) : null}

      {/* Con las reglas viejas no se anota nada: el avance diría cualquier cosa. */}
      {card && !outdatedTerms ? (
        <AlbumPreview album={card.album} onFrame={() => setSheet('frame')} />
      ) : null}

      <PerfilRows card={card} onOpen={openGuarded} />

      <PerfilSheets
        sheet={sheet}
        setSheet={setSheet}
        card={card}
        nicknameDefault={nicknameDefault}
        done={done}
        onAccepted={() => {
          setThenEdit(true)
          done()
        }}
        acceptCardAction={acceptCardAction}
        editCardAction={editCardAction}
        setProfileAction={setProfileAction}
        chooseNicknameAction={chooseNicknameAction}
        setFaceAction={setFaceAction}
      />
      {newFrame && card ? (
        <FrameMoment
          card={card}
          frame={newFrame}
          onShare={card.played > 0 ? () => celebrate('share') : null}
          onClose={() => celebrate(null)}
        />
      ) : null}
    </main>
  )
}

/** Las filas de abajo: editar, la cara, y bloquear o denunciar. */
function PerfilRows({ card, onOpen }: { card: PlayerCard | null; onOpen: (sheet: Sheet) => void }) {
  return (
    <>
      <button type="button" className="rk-row" onClick={() => onOpen('edit')}>
        Editar apodo y puesto
        <CaretRightIcon size={18} aria-hidden="true" />
      </button>
      {card && (card.album.face || card.photoUrl) ? (
        <button type="button" className="rk-row" onClick={() => onOpen('face')}>
          Cambiar tu cara
          <CaretRightIcon size={18} aria-hidden="true" />
        </button>
      ) : null}
      <Link href="/rival/perfil/bloqueados" className="rk-row">
        Bloquear o denunciar a alguien
        <CaretRightIcon size={18} aria-hidden="true" />
      </Link>
      <Link href="/rival/reglas" className="rk-row">
        Reglas de RIVAL
        <CaretRightIcon size={18} aria-hidden="true" />
      </Link>
    </>
  )
}

/** Cuánto falta para el marco que sigue y el álbum. */
function AlbumPreview({ album, onFrame }: { album: CardAlbum; onFrame: () => void }) {
  const next = nextFrame(album.frame, album.progress.played)
  return (
    <>
      <button type="button" className="rk-progress" onClick={onFrame}>
        <span>
          <b>{next ? frameProgressText(next) : 'Llegaste al marco más alto'}</b>
          <span className="rs-meter" aria-hidden="true">
            {Array.from({ length: 10 }, (_, i) => (
              <i key={i} data-on={!next || i < next.steps} />
            ))}
          </span>
        </span>
        <CaretRightIcon size={18} aria-hidden="true" />
      </button>
      <Link href="/rival/perfil/album" className="rk-strip">
        <span>
          <b>Tu álbum</b>
          <em>
            {album.badges.length} de {CARD_BADGES.length}
            <CaretRightIcon size={18} aria-hidden="true" />
          </em>
        </span>
        <span className="rk-strip-row">
          {stripBadges(album).map(({ badge, won }) => (
            <Art
              key={badge}
              src={cardArt.badge(badge, won)}
              alt={won ? BADGE_INFO[badge].name : ''}
            />
          ))}
        </span>
      </Link>
    </>
  )
}

/** La hoja abierta, si hay una. */
function PerfilSheets({
  sheet,
  setSheet,
  card,
  nicknameDefault,
  done,
  onAccepted,
  acceptCardAction,
  editCardAction,
  setProfileAction,
  chooseNicknameAction,
  setFaceAction,
}: {
  setFaceAction: SetCardFaceAction
  chooseNicknameAction: ChooseNewNicknameAction | undefined
  sheet: Sheet | null
  setSheet: (sheet: Sheet | null) => void
  card: PlayerCard | null
  nicknameDefault: string
  /** Cierra y refresca. */
  done: () => void
  /** Eligió el apodo por primera vez. */
  onAccepted: () => void
  acceptCardAction: AcceptCardAction
  editCardAction: EditCardAction
  setProfileAction: SetProfileAction
}) {
  const close = () => setSheet(null)
  return (
    <>
      {sheet === 'counts' ? <WhatCountsSheet onClose={close} /> : null}
      {sheet === 'share' && card ? (
        <ShareCardSheet
          hasPhoto={card.photoUrl !== null && card.album.face === null}
          hasFace={card.album.face !== null}
          onClose={close}
        />
      ) : null}
      {sheet === 'edit' ? (
        <EditSheet
          card={card}
          nicknameDefault={nicknameDefault}
          onClose={close}
          onSaved={done}
          onAccepted={onAccepted}
          onQuestionnaire={() => setSheet('questions')}
          acceptCardAction={acceptCardAction}
          editCardAction={editCardAction}
        />
      ) : null}
      {card ? (
        <AwardSheet
          sheet={sheet}
          card={card}
          onClose={close}
          onSaved={done}
          setFaceAction={setFaceAction}
        />
      ) : null}
      {sheet === 'questions' ? (
        <ProfileSheet onClose={done} setProfileAction={setProfileAction} />
      ) : null}
      {sheet === 'rename' && chooseNicknameAction ? (
        <NicknameRemovedPrompt chooseAction={chooseNicknameAction} onClose={close} />
      ) : null}
      {sheet === 'terms' && card ? (
        <TermsPrompt nickname={card.nickname} acceptAction={acceptCardAction} onClose={close} />
      ) : null}
    </>
  )
}

/** Editar apodo y puesto. Sin carta todavía: primero el apodo y las reglas, como en el primer "Voy". */
function EditSheet({
  card,
  nicknameDefault,
  onClose,
  onSaved,
  onAccepted,
  onQuestionnaire,
  acceptCardAction,
  editCardAction,
}: {
  card: PlayerCard | null
  nicknameDefault: string
  onClose: () => void
  onSaved: () => void
  onAccepted: () => void
  onQuestionnaire: () => void
  acceptCardAction: AcceptCardAction
  editCardAction: EditCardAction
}) {
  if (card) {
    return (
      <EditCardSheet
        nickname={card.nickname}
        position={card.position}
        onClose={onClose}
        onSaved={onSaved}
        onQuestionnaire={card.questionnaireDone ? null : onQuestionnaire}
        editAction={editCardAction}
      />
    )
  }
  return (
    <NicknameSheet
      open
      onOpenChange={(o) => !o && onClose()}
      defaultNickname={nicknameDefault}
      submitLabel="Seguir"
      onSubmit={async (value) => {
        const res = await acceptCardAction(value)
        if (!res.success) return { error: res.error }
        onAccepted()
        return null
      }}
    />
  )
}

/** "Tu marco" y "Elegí tu cara". */
function AwardSheet({
  sheet,
  card,
  onClose,
  onSaved,
  setFaceAction,
}: {
  sheet: Sheet | null
  card: PlayerCard
  onClose: () => void
  onSaved: () => void
  setFaceAction: SetCardFaceAction
}) {
  if (sheet === 'frame') return <FrameSheet album={card.album} onClose={onClose} />
  if (sheet !== 'face') return null
  return (
    <FaceSheet
      current={card.album.face}
      hasPhoto={card.photoUrl !== null}
      onClose={onClose}
      onSaved={onSaved}
      setFaceAction={setFaceAction}
    />
  )
}
