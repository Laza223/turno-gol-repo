'use client'

import Link from 'next/link'
import { startTransition, useEffect, useRef, useState, useTransition } from 'react'
import { unstable_rethrow, useRouter } from 'next/navigation'
import { clubShareHref, isClubNumber } from '@/modules/rival/club-display'
import {
  DEFAULT_CLUB_LOOK,
  isValidInitials,
  normalizeClubName,
  type ClubLook,
} from '@/modules/rival/club-visual'
import { RIVAL_OFFLINE_MESSAGE } from '@/modules/rival/rival-copy'
import type { CheckClubNameAction, FoundClubAction } from '../../club-actions'
import type { AcceptCardAction } from '../../matchday-actions'
import { NicknameSheet } from '../../stadium/NicknameSheet'
import { ClubCrest, ClubKit } from '../ClubArt'
import { ClubMoment } from '../ClubMoment'
import {
  ColorPicker,
  NumberPicker,
  PatternPicker,
  ShieldPicker,
  TenantPicker,
  type HomeTenant,
} from '../ClubPickers'
import { ClubNameFields, useNameCheck } from '../ClubSheets'

type Step = 1 | 2 | 3

const TITLES: Record<Step, string> = {
  1: '¿Cómo se llama?',
  2: 'El escudo',
  3: 'La camiseta',
}

/** Fundar un club (maquetas 3B, 3C y 3D) y el festejo (m1). */
export function FoundWizard({
  tenants,
  now,
  needsCard,
  defaultNickname,
  checkNameAction,
  foundAction,
  acceptAction,
}: {
  tenants: HomeTenant[]
  now: Date
  /** Sin carta de RIVAL o con las reglas viejas: antes de fundar, el apodo. */
  needsCard: boolean
  defaultNickname: string
  checkNameAction: CheckClubNameAction
  foundAction: FoundClubAction
  acceptAction: AcceptCardAction
}) {
  const router = useRouter()
  const [step, setStep] = useState<Step>(1)
  const [name, setName] = useState('')
  const [initials, setInitials] = useState('')
  const [initialsTouched, setInitialsTouched] = useState(false)
  const [home, setHome] = useState<string | null>(null)
  const [look, setLook] = useState<Omit<ClubLook, 'initials'>>(DEFAULT_CLUB_LOOK)
  const [number, setNumber] = useState<number | null>(10)
  const [nickOpen, setNickOpen] = useState(false)
  const [nickname, setNickname] = useState(defaultNickname)
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()
  const [done, setDone] = useState<{ inviteUrl: string | null; createdAt: Date } | null>(null)
  const check = useNameCheck(name, null, '', checkNameAction)
  // Al cambiar de paso, el foco va al título del paso nuevo (teclado y lector de pantalla).
  const titleRef = useRef<HTMLHeadingElement | null>(null)
  const firstStep = useRef(true)
  // Hasta qué paso llegó desde que abrió: las entradas viejas del historial sobreviven a una recarga.
  const reached = useRef(1)
  useEffect(() => {
    if (firstStep.current) {
      firstStep.current = false
      return
    }
    titleRef.current?.focus()
  }, [step])

  // Cada paso es una entrada del historial: el "atrás" del celular vuelve al paso anterior en vez de
  // borrar todo. Una recarga arranca del primero, sin importar lo que diga la dirección.
  useEffect(() => {
    // Tras una recarga la dirección trae el paso viejo: sin limpiarla, "atrás" saltaría para adelante.
    const url = new URL(window.location.href)
    if (url.searchParams.has('paso')) {
      url.searchParams.delete('paso')
      window.history.replaceState(null, '', url)
    }
    const onPop = () => {
      const asked = Number(new URLSearchParams(window.location.search).get('paso') ?? '1')
      setStep((asked === 2 || asked === 3) && asked <= reached.current ? asked : 1)
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  const full: ClubLook = { ...look, initials: initials || '?' }
  const value = normalizeClubName(name)
  const stepOk =
    step === 1
      ? value.length >= 3 && isValidInitials(initials) && check.tone !== 'bad'
      : step === 2
        ? look.colorA !== look.colorB
        : isClubNumber(number)

  async function found(): Promise<string | null> {
    if (number === null) return 'Elegí tu número.'
    const res = await foundAction({
      name: value,
      initials,
      ...look,
      homeTenantId: home,
      number,
    })
    if (!res.success) return res.error
    startTransition(() => setDone({ inviteUrl: res.inviteUrl, createdAt: new Date(res.createdAt) }))
    return null
  }

  function next() {
    setError(null)
    if (step < 3) {
      const url = new URL(window.location.href)
      url.searchParams.set('paso', String(step + 1))
      window.history.pushState(null, '', url)
      reached.current = Math.max(reached.current, step + 1)
      setStep((s) => (s + 1) as Step)
      window.scrollTo({ top: 0 })
      return
    }
    if (needsCard) {
      setNickOpen(true)
      return
    }
    start(async () => {
      try {
        const err = await found()
        if (err) startTransition(() => setError(err))
      } catch (e) {
        unstable_rethrow(e)
        startTransition(() => setError(RIVAL_OFFLINE_MESSAGE))
      }
    })
  }

  if (done && number !== null) {
    return (
      <ClubMoment
        name={value}
        look={full}
        moment={{
          kind: 'founded',
          number,
          createdAt: done.createdAt,
          shareHref: done.inviteUrl ? clubShareHref(value, done.inviteUrl) : null,
        }}
        now={now}
        onClose={() => {
          router.replace('/rival/club')
          router.refresh()
        }}
      />
    )
  }

  return (
    <main className="rs-screen">
      <header className="rs-top">
        {step === 1 ? (
          <Link href="/rival/club" className="rs-icon-btn" aria-label="Volver">
            <span aria-hidden="true">←</span>
          </Link>
        ) : (
          <button
            type="button"
            className="rs-icon-btn"
            aria-label="Volver"
            onClick={() => window.history.back()}
          >
            <span aria-hidden="true">←</span>
          </button>
        )}
        <span className="rs-label" aria-label={`Paso ${step} de 3`}>
          {step} de 3
        </span>
      </header>

      {step === 1 ? (
        <>
          <h1 ref={titleRef} tabIndex={-1} className="rs-h1 rs-title">
            {TITLES[1]}
          </h1>
          <ClubNameFields
            name={name}
            initials={initials}
            onName={setName}
            onInitials={(v, manual) => {
              if (manual) setInitialsTouched(true)
              setInitials(v)
            }}
            check={check}
            initialsTouched={initialsTouched}
            onEnter={() => {
              if (stepOk) next()
            }}
          />
          <TenantPicker tenants={tenants} value={home} onChange={setHome} />
          <p className="rs-hint">
            Poné un nombre de equipo, no de una persona. Mientras el club está en formación lo podés
            cambiar.
          </p>
        </>
      ) : null}

      {step === 2 ? (
        <>
          <h1 ref={titleRef} tabIndex={-1} className="sr-only">
            {TITLES[2]}
          </h1>
          <div className="rc-preview">
            <ClubCrest look={full} size={170} className="rc-glow" />
          </div>
          <ShieldPicker look={full} onChange={(shield) => setLook((l) => ({ ...l, shield }))} />
          <ColorPicker
            label="Color principal"
            value={look.colorA}
            other={look.colorB}
            onChange={(colorA) => setLook((l) => ({ ...l, colorA }))}
          />
          <ColorPicker
            label="Segundo color"
            value={look.colorB}
            other={look.colorA}
            onChange={(colorB) => setLook((l) => ({ ...l, colorB }))}
          />
        </>
      ) : null}

      {step === 3 ? (
        <>
          <h1 ref={titleRef} tabIndex={-1} className="sr-only">
            {TITLES[3]}
          </h1>
          <div className="rc-preview">
            <ClubKit
              look={look}
              number={number}
              nickname={nickname}
              size={170}
              className="rc-glow"
            />
          </div>
          <PatternPicker look={full} onChange={(pattern) => setLook((l) => ({ ...l, pattern }))} />
          <div className="mt-4">
            <NumberPicker value={number} onChange={setNumber} taken={[]} label="Tu número" />
          </div>
        </>
      ) : null}

      {error ? (
        <p role="alert" className="rs-error">
          {error}
        </p>
      ) : null}

      <div className="rs-dock">
        <button
          type="button"
          className="rs-cta"
          disabled={!stepOk || pending}
          aria-busy={pending}
          onClick={next}
        >
          {step < 3 ? 'Seguir' : pending ? 'Fundando…' : 'Fundar club'}
        </button>
      </div>

      <NicknameSheet
        open={nickOpen}
        onOpenChange={setNickOpen}
        defaultNickname={nickname}
        title="¿Cómo te dicen en la cancha?"
        description="Así te ven los del club."
        submitLabel="Fundar club"
        onSubmit={async (nick) => {
          const accepted = await acceptAction(nick)
          if (!accepted.success) return { error: accepted.error }
          setNickname(nick)
          const err = await found()
          if (err) return { error: err }
          setNickOpen(false)
          return null
        }}
      />
    </main>
  )
}
