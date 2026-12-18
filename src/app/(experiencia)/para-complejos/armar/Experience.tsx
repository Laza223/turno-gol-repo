'use client'

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { track } from '@vercel/analytics'
import { ArrowLeftIcon, SpeakerHighIcon, SpeakerSlashIcon } from '@phosphor-icons/react/ssr'
import type { LeadDraft, LeadStep, StoryStep } from '@/modules/leads/lead.schema'
import {
  firstIncompleteStep,
  markSeen,
  nextStep,
  prevStep,
  stepSegment,
} from '@/modules/leads/lead-machine'
import { parseSharedLead } from '@/modules/leads/lead-message'
import { clearLeadDraft, patchLeadDraft, useLeadDraft } from './lead-draft-store'
import { GuideVoiceProvider, useActivateVoice, useGuideVoice } from './guide-voice'
import { useToday } from './escena-datos'
import { Canchas, Fijo, Horario, Perder, type SceneNav } from './escenas-armar'
import { Casa, Nico, Rival } from './escenas-noche'
import { Cierre, Dudas, Dueno } from './escenas-cierre'
import './experiencia.css'

/** Lo que se ve: una escena del recorrido o la portada del link que mandó el encargado. */
type View = LeadStep | 'dueno'

const noop = () => () => {}

/** Qué parte de la escena se ve, para la medición. Nunca lleva el nombre del complejo. */
function subLabel(view: View, sub: string): string {
  if (!sub) return ''
  if (/^\d/.test(sub)) return view === 'horario' ? 'cierra' : 'hora'
  return sub.split('-')[0] ?? ''
}

function VoiceToggle() {
  const { on, setOn } = useGuideVoice()
  const activate = useActivateVoice()
  return (
    <button
      type="button"
      className="xp-back xp-voicetoggle"
      aria-label={on ? 'Apagar la voz' : 'Activar la voz'}
      aria-pressed={on}
      onClick={() => (on ? setOn(false) : activate())}
    >
      {on ? <SpeakerHighIcon aria-hidden size={20} /> : <SpeakerSlashIcon aria-hidden size={20} />}
    </button>
  )
}

type SceneProps = {
  view: View
  draft: LeadDraft
  today: Date | null
  nav: SceneNav
  shared: LeadDraft | null
  prices: readonly number[]
  nicoDay: number | null
  onBooked: (weekday: number) => void
  go: (to: View) => void
  save: (patch: LeadDraft, to: View) => void
}

/** La escena que toca. Cada una avisa qué guardar y a dónde sigue. */
function SceneView({
  view,
  draft,
  today,
  nav,
  shared,
  prices,
  nicoDay,
  onBooked,
  go,
  save,
}: SceneProps) {
  const seenAnd = (step: StoryStep) => save({ seen: markSeen(draft, step) }, nextStep(step))
  return (
    <>
      {view === 'perder' && <Perder today={today} nav={nav} onNext={() => seenAnd('perder')} />}
      {view === 'canchas' && <Canchas nav={nav} onPick={(courts) => save({ courts }, 'horario')} />}
      {view === 'horario' && (
        <Horario draft={draft} nav={nav} onDone={(schedule) => save({ schedule }, 'fijo')} />
      )}
      {view === 'fijo' && today && (
        <Fijo
          draft={draft}
          today={today}
          nav={nav}
          onFixed={(fixed) => patchLeadDraft({ fixed })}
          onNext={() => go('nico')}
        />
      )}
      {view === 'nico' && today && (
        <Nico
          draft={draft}
          today={today}
          nav={nav}
          onBooked={onBooked}
          onNext={() => seenAnd('nico')}
        />
      )}
      {view === 'rival' && (
        <Rival
          weekday={nicoDay ?? draft.fixed?.day ?? 4}
          nav={nav}
          onNext={() => seenAnd('rival')}
        />
      )}
      {view === 'casa' && <Casa draft={draft} onNext={() => seenAnd('casa')} />}
      {view === 'dudas' && (
        <Dudas
          draft={draft}
          onDoubt={(doubt) => patchLeadDraft({ doubt })}
          onNext={() => seenAnd('dudas')}
        />
      )}
      {view === 'cierre' && (
        <Cierre
          draft={draft}
          prices={prices}
          onName={(name) => patchLeadDraft({ name })}
          onRestart={() => {
            clearLeadDraft()
            go('perder')
          }}
        />
      )}
      {view === 'dueno' && shared && (
        <Dueno
          draft={shared}
          onNext={() => {
            // El borrador pasa a ser el del dueño: lo que traía de otra visita se reemplaza.
            save(
              {
                courts: shared.courts,
                schedule: shared.schedule,
                fixed: shared.fixed,
                name: undefined,
                doubt: undefined,
                seen: ['perder'],
              },
              'nico',
            )
            // Sin el link en la dirección, recargar retoma donde iba y no vuelve a la portada.
            window.history.replaceState(null, '', window.location.pathname)
          }}
        />
      )}
    </>
  )
}

function TopBar({ view, sub, onBack }: { view: View; sub: string; onBack: () => void }) {
  return (
    <div className="xp-top">
      <button
        type="button"
        className="xp-back"
        hidden={(view === 'perder' && !sub) || view === 'dueno'}
        aria-label="Volver"
        onClick={onBack}
      >
        <ArrowLeftIcon aria-hidden size={22} />
      </button>
      <div className="xp-progress" aria-hidden>
        {[0, 1, 2, 3, 4].map((n) => (
          <i key={n} data-on={n <= (view === 'dueno' ? 0 : stepSegment(view))} />
        ))}
      </div>
      <VoiceToggle />
      <span className="xp-brand">
        Turno<b>Gol</b>
      </span>
    </div>
  )
}

/** `prices`: lista del plan por cantidad de canchas, en centavos. La pasa la página. */
export function Experience({ prices }: { prices: readonly number[] }) {
  const { ready, draft } = useLeadDraft()
  const today = useToday()
  // El link que manda el encargado trae canchas, horario y fijo: el dueño arranca con eso armado.
  const search = useSyncExternalStore(
    noop,
    () => window.location.search,
    () => '',
  )
  const shared = useMemo(() => parseSharedLead(search), [search])
  const [picked, setPicked] = useState<View | null>(null)
  const [sub, setSubState] = useState('')
  const [nicoDay, setNicoDay] = useState<number | null>(null)
  const moved = useRef(false)
  const view: View = picked ?? (!ready ? 'perder' : shared ? 'dueno' : firstIncompleteStep(draft))

  // Moverse dentro de una escena la fija: si no, guardar un dato (el fijo, por ejemplo) haría que
  // quien retomó un borrador salte a la escena siguiente antes de ver lo que acaba de cargar.
  const setSub = useCallback(
    (next: string) => {
      moved.current = true
      setPicked((current) => current ?? view)
      setSubState(next)
    },
    [view],
  )
  const go = (to: View) => {
    moved.current = true
    setPicked(to)
    setSubState('')
  }
  const nav: SceneNav = { sub, setSub }
  const save = (patch: LeadDraft, to: View) => {
    patchLeadDraft(patch)
    go(to)
  }

  const paso = [view, subLabel(view, sub)].filter(Boolean).join('-')
  // Un evento por pantalla vista: muestra en qué escena se va la gente.
  useEffect(() => {
    if (ready) track('experiencia_paso', { paso })
  }, [ready, paso])

  // Al cambiar de escena o de parte, el foco va al contenedor: sin esto cae al body.
  const viewRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (moved.current) viewRef.current?.focus({ preventScroll: true })
  }, [view, sub])

  const back = () => {
    if (sub) setSub('')
    else if (view !== 'dueno') go(prevStep(view))
  }
  const night = view === 'perder' || (view === 'nico' && sub.startsWith('entro'))

  return (
    <GuideVoiceProvider>
      <div className={night ? 'xp xp--noche' : 'xp'}>
        <div className="xp__col">
          <TopBar view={view} sub={sub} onBack={back} />

          <div key={view} ref={viewRef} className="xp-view" tabIndex={-1}>
            <SceneView
              view={view}
              draft={draft}
              today={today}
              nav={nav}
              shared={shared}
              prices={prices}
              nicoDay={nicoDay}
              onBooked={setNicoDay}
              go={go}
              save={save}
            />
          </div>
        </div>
      </div>
    </GuideVoiceProvider>
  )
}
