'use client'

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { track } from '@vercel/analytics'

/**
 * Voz del personaje. Cada frase es un archivo en `public/experiencia/guia/` con el mismo texto que
 * su globo (dicho, no leído: "23:40" se dice "las once y cuarenta").
 *
 * Arranca en silencio: suena solo si el dueño toca "Activar voz". Un único elemento de audio para
 * todas las frases, porque iOS solo deja reproducir sin un toque de por medio a un elemento que
 * ya sonó una vez desde un toque; el que lo destraba es el de "Activar voz".
 */
export type GuideLine =
  | '00-hola'
  | '01-mensajes'
  | '02-canchas'
  | '03-abre'
  | '04-cierra'
  | '05-nombre'
  | '06-cobrar'
  | '07-cobrado'
  | '08-reserva'
  | '09-caja'

let player: HTMLAudioElement | null = null
const speakingListeners = new Set<(speaking: boolean) => void>()

function getPlayer(): HTMLAudioElement {
  if (!player) {
    player = new Audio()
    player.preload = 'auto'
    const notify = (speaking: boolean) => () => speakingListeners.forEach((l) => l(speaking))
    player.addEventListener('playing', notify(true))
    player.addEventListener('pause', notify(false))
    player.addEventListener('ended', notify(false))
  }
  return player
}

function playLine(line: GuideLine): void {
  const el = getPlayer()
  el.src = `/experiencia/guia/${line}.mp3`
  // Si el navegador no lo deja sonar, queda el globo escrito: no hay nada que avisar.
  void el.play().catch(() => {})
}

/** Corta la frase que esté sonando (al sonar el audio del dueño, al cambiar de pantalla o al apagar). */
export function stopGuide(): void {
  player?.pause()
}

const GuideVoiceContext = createContext<{ on: boolean; setOn: (on: boolean) => void }>({
  on: false,
  setOn: () => {},
})

export function GuideVoiceProvider({ children }: { children: ReactNode }) {
  const [on, setOnState] = useState(false)
  const setOn = (next: boolean) => {
    track('experiencia_voz', { prendida: next })
    if (!next) stopGuide()
    setOnState(next)
  }
  return <GuideVoiceContext.Provider value={{ on, setOn }}>{children}</GuideVoiceContext.Provider>
}

export function useGuideVoice() {
  return useContext(GuideVoiceContext)
}

/** Prende la voz desde un toque y saluda: ese toque es el que destraba el audio en iOS. */
export function useActivateVoice(): () => void {
  const { setOn } = useGuideVoice()
  return () => {
    setOn(true)
    playLine('00-hola')
  }
}

/**
 * Dice la frase al aparecer (si la voz está prendida) y la corta al irse. Devuelve si está
 * hablando, para que la boca del personaje se mueva solo mientras suena.
 */
export function useGuideLine(line: GuideLine | undefined): boolean {
  const { on } = useGuideVoice()
  const [speaking, setSpeaking] = useState(false)
  useEffect(() => {
    if (!on || !line) return
    speakingListeners.add(setSpeaking)
    playLine(line)
    return () => {
      speakingListeners.delete(setSpeaking)
      stopGuide()
      setSpeaking(false)
    }
  }, [on, line])
  return on && speaking
}
