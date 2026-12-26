'use client'

import { unstable_rethrow } from 'next/navigation'
import { useEffect, useRef, useState, useTransition } from 'react'
import { POSITION_LABEL } from '@/modules/rival/card-display'
import {
  PROFILE_POSITIONS,
  type MatchdayRole,
  type ProfilePosition,
} from '@/modules/rival/matchday.schema'
import { RIVAL_OFFLINE_MESSAGE } from '@/modules/rival/rival-copy'
import type { SetProfileAction, SkipProfileAction } from '../../../matchday-actions'
import { StadiumSheet } from '../../../stadium/StadiumSheet'

/** Las tres preguntas cerradas (Blueprint 2B-2, textos exactos). La opción n vale n puntos. */
const QUESTIONS: { title: string; answers: { label: string; detail: string }[] }[] = [
  {
    title: '¿Cada cuánto pisás una cancha hoy?',
    answers: [
      { label: 'De vez en cuando', detail: 'Cuando pinta, menos de 2 veces al mes' },
      { label: 'Todas las semanas', detail: 'Tengo mi fijo, juego 1 o 2 veces por semana' },
      { label: 'No paro de jugar', detail: '3 o más veces por semana, vengo con aire' },
    ],
  },
  {
    title: '¿Cuál es tu historia jugando al fútbol?',
    answers: [
      { label: 'Puro picado con amigos', detail: 'Siempre informal, para moverse y pasarla bien' },
      {
        label: 'Torneos de sintético',
        detail: 'Juego o jugué ligas amateur o campeonatos locales',
      },
      {
        label: 'Club o inferiores',
        detail: 'Hice inferiores, escuelita competitiva o liga federada',
      },
    ],
  },
  {
    title: '¿En qué ritmo de partido te sentís más cómodo?',
    answers: [
      { label: 'Tranqui', detail: 'Cero roce, priorizo divertirme y el post-partido' },
      { label: 'Parejo y peleado', detail: 'Me gusta correrla y ganar, pero buena onda' },
      { label: 'Picante y al palo', detail: 'Ritmo alto, marca pegada y jugar a ganarlo en serio' },
    ],
  },
]

// Después de un "Voy" lo primero es que ya quedó anotado: las preguntas son aparte y opcionales.
const AFTER_JOIN = {
  title: 'Ya estás anotado',
  subtitle:
    'Si querés, contestá 4 preguntas y armamos equipos más parejos. Nadie ve tus respuestas.',
}
const FROM_CARD = {
  title: 'Armamos tu carta para armar equipos parejos',
  subtitle: 'Solo sirve para equilibrar los partidos. Nadie ve tus respuestas.',
}
const STEPS = 1 + QUESTIONS.length

/**
 * El cuestionario de división (maquetas 2A a 2C): se abre solo, una vez, después del primer "Voy".
 * Un toque por pregunta y pasa sola a la siguiente. "Saltar" (o cerrar la hoja) guarda el puesto
 * según cómo se anotó y la división del medio. Al terminar dice "¡Listo!" y NO muestra la división
 * (tampoco Tu Carta: decisión 2026-12-22). Las respuestas viajan a la base y no se guardan.
 *
 * Desde Tu Carta se abre a pedido, sin `skip`: cerrarla no guarda nada y se puede volver a abrir.
 */
export function ProfileSheet({
  skip,
  onClose,
  setProfileAction,
}: {
  /** Después de un "Voy": cómo se anotó (si saltea, arquero o jugador de campo). */
  skip?: { role: MatchdayRole; action: SkipProfileAction }
  onClose: () => void
  setProfileAction: SetProfileAction
}) {
  const [step, setStep] = useState(0)
  const [position, setPosition] = useState<ProfilePosition | null>(null)
  const [answers, setAnswers] = useState<number[]>([])
  const [done, setDone] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const questionRef = useRef<HTMLHeadingElement>(null)
  const closing = useRef(false)

  // Cada paso nuevo anuncia su pregunta (el foco va al título del paso, no al principio de la hoja).
  useEffect(() => {
    if (step > 0) questionRef.current?.focus()
  }, [step])

  function close() {
    if (closing.current) return
    closing.current = true
    // Cerrar sin terminar es "Saltar": no se vuelve a preguntar. Si falla, se pregunta en el
    // próximo "Voy" (no vale la pena frenar a la persona por esto).
    if (!done && skip) void skip.action(skip.role).catch(() => undefined)
    onClose()
  }

  function submit(all: number[]) {
    if (!position) return
    setError(null)
    startTransition(async () => {
      try {
        const res = await setProfileAction({
          position,
          q1: all[0] ?? 0,
          q2: all[1] ?? 0,
          q3: all[2] ?? 0,
        })
        if (res.success) {
          startTransition(() => setDone(true))
          return
        }
        const msg = res.error
        startTransition(() => setError(msg))
      } catch (err) {
        unstable_rethrow(err)
        startTransition(() => setError(RIVAL_OFFLINE_MESSAGE))
      }
    })
  }

  function answer(value: number) {
    const next = [...answers.slice(0, step - 1), value]
    setAnswers(next)
    if (step < STEPS - 1) setStep(step + 1)
    else submit(next)
  }

  if (done) {
    return (
      <StadiumSheet open onOpenChange={(o) => !o && close()} title="¡Listo!">
        <p className="rs-profile-done">Con esto armamos equipos parejos.</p>
        <div className="rs-stack">
          <button type="button" className="rs-cta" onClick={close}>
            {skip ? 'Volver al partido' : 'Listo'}
          </button>
        </div>
      </StadiumSheet>
    )
  }

  const question = step > 0 ? QUESTIONS[step - 1]! : null
  const copy = skip ? AFTER_JOIN : FROM_CARD
  return (
    <StadiumSheet
      open
      onOpenChange={(o) => !o && close()}
      title={copy.title}
      titleHidden={step > 0}
      description={step === 0 ? copy.subtitle : undefined}
      {...(skip ? { closeLabel: 'Saltar' } : {})}
    >
      <ol className="rs-progress" aria-label={`Paso ${step + 1} de ${STEPS}`}>
        {Array.from({ length: STEPS }, (_, i) => (
          <li key={i} data-on={i <= step ? 'true' : 'false'} aria-hidden="true" />
        ))}
      </ol>

      {question === null ? (
        <section aria-labelledby="rs-profile-q0">
          <h3 id="rs-profile-q0" className="rs-question">
            ¿De qué jugás habitualmente?
          </h3>
          <div className="rs-chips" role="group" aria-labelledby="rs-profile-q0">
            {PROFILE_POSITIONS.map((p) => (
              <button
                key={p}
                type="button"
                className="rs-pill"
                aria-pressed={position === p}
                onClick={() => {
                  setPosition(p)
                  setStep(1)
                }}
              >
                {POSITION_LABEL[p]}
              </button>
            ))}
          </div>
        </section>
      ) : (
        <section aria-labelledby={`rs-profile-q${step}`}>
          <h3 id={`rs-profile-q${step}`} ref={questionRef} tabIndex={-1} className="rs-question">
            {question.title}
          </h3>
          <div className="rs-stack" role="group" aria-labelledby={`rs-profile-q${step}`}>
            {question.answers.map((a, i) => (
              <button
                key={a.label}
                type="button"
                className="rs-option"
                aria-pressed={answers[step - 1] === i + 1}
                disabled={pending}
                onClick={() => answer(i + 1)}
              >
                <b>{a.label}</b>
                <small>{a.detail}</small>
              </button>
            ))}
          </div>
          {error ? (
            <p role="alert" className="rs-error">
              {error}
            </p>
          ) : null}
          <button
            type="button"
            className="rs-text-btn mt-3"
            disabled={pending}
            onClick={() => setStep(step - 1)}
          >
            <span aria-hidden="true">← </span>Volver
          </button>
        </section>
      )}
    </StadiumSheet>
  )
}
