'use client'

import { CaretRightIcon } from '@phosphor-icons/react/ssr'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import type { PlayerCard } from '@/modules/rival/card.types'
import { ProfileSheet } from '../cancha/[code]/matchday/ProfileSheet'
import type { AcceptCardAction, EditCardAction, SetProfileAction } from '../matchday-actions'
import type { ChooseNewNicknameAction } from '../safety-actions'
import { NicknameRemovedPrompt } from '../stadium/NicknameRemovedPrompt'
import { NicknameSheet } from '../stadium/NicknameSheet'
import { RivalLogo } from '../stadium/RivalLogo'
import { TermsPrompt } from '../stadium/TermsPrompt'
import { CardFace } from './CardFace'
import { EditCardSheet, ShareCardSheet, WhatCountsSheet } from './CardSheets'

type Sheet = 'counts' | 'edit' | 'share' | 'questions' | 'terms' | 'rename'

const EMPTY = {
  position: null,
  photoUrl: null,
  club: null,
  played: 0,
  wins: 0,
  figuras: 0,
  weeks: 0,
}

/** Tu Carta (maquetas 1A a 1F). La ve solo su dueño. */
export function PerfilView({
  card,
  nicknameDefault,
  outdatedTerms,
  canArm,
  acceptCardAction,
  editCardAction,
  setProfileAction,
  hasBlocked = false,
  chooseNicknameAction,
}: {
  /** Bloqueó a alguien: aparece la fila para verlos. */
  hasBlocked?: boolean
  /** Solo si TurnoGol le sacó el apodo: se le pide otro. */
  chooseNicknameAction?: ChooseNewNicknameAction | undefined
  /** `null` = está en la lista y todavía no eligió apodo. */
  card: PlayerCard | null
  nicknameDefault: string
  /** Aceptó reglas viejas: mira su Carta, pero para editar o compartir primero acepta las nuevas. */
  outdatedTerms: boolean
  /** Está en la lista: puede armar un partido. */
  canArm: boolean
  acceptCardAction: AcceptCardAction
  editCardAction: EditCardAction
  setProfileAction: SetProfileAction
}) {
  const router = useRouter()
  // Lo que hay que resolver antes de editar o compartir. Elegir apodo ya acepta las reglas.
  const gate: Sheet | null = chooseNicknameAction ? 'rename' : outdatedTerms ? 'terms' : null
  const [sheet, setSheet] = useState<Sheet | null>(gate)
  const [thenEdit, setThenEdit] = useState(false)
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

  return (
    <main className="rs-screen">
      <header className="rs-top">
        <RivalLogo />
        <Link href="/configuracion" className="rs-ghost">
          Cuenta
        </Link>
      </header>
      <h1 className="sr-only">Tu Carta</h1>

      <CardFace card={card ?? { ...EMPTY, nickname: nicknameDefault }} />
      <p className="rk-caption">
        Últimos 12 meses ·{' '}
        <button type="button" className="rs-link" onClick={() => setSheet('counts')}>
          Qué cuenta
        </button>
      </p>

      {card && card.played > 0 ? (
        <button type="button" className="rs-cta w-full" onClick={() => openGuarded('share')}>
          Compartir en WhatsApp/IG
        </button>
      ) : (
        <Link href={canArm ? '/rival/armar' : '/explorar'} className="rs-cta w-full">
          {canArm ? 'Armar partido' : 'Reservar cancha'}
        </Link>
      )}

      <button type="button" className="rk-row" onClick={() => openGuarded('edit')}>
        Editar apodo y puesto
        <CaretRightIcon size={18} aria-hidden="true" />
      </button>
      {hasBlocked ? (
        <Link href="/rival/perfil/bloqueados" className="rk-row">
          Personas bloqueadas
          <CaretRightIcon size={18} aria-hidden="true" />
        </Link>
      ) : null}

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
      />
    </main>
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
}: {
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
        <ShareCardSheet hasPhoto={card.photoUrl !== null} onClose={close} />
      ) : null}
      {sheet === 'edit' && card ? (
        <EditCardSheet
          nickname={card.nickname}
          position={card.position}
          onClose={close}
          onSaved={done}
          onQuestionnaire={card.questionnaireDone ? null : () => setSheet('questions')}
          editAction={editCardAction}
        />
      ) : null}
      {/* Sin carta todavía: primero el apodo y las reglas, como en el primer "Voy"; después, el puesto. */}
      {sheet === 'edit' && !card ? (
        <NicknameSheet
          open
          onOpenChange={(o) => !o && close()}
          defaultNickname={nicknameDefault}
          submitLabel="Seguir"
          onSubmit={async (value) => {
            const res = await acceptCardAction(value)
            if (!res.success) return { error: res.error }
            onAccepted()
            return null
          }}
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
