'use client'

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { track } from '@vercel/analytics'
import { onSpeaking, playLine, stopGuide, type GuideLine } from './guide-player'

/**
 * Voz del personaje: arranca en silencio y suena solo si el dueño toca "Activar voz".
 * El reproductor está en `guide-player.ts`.
 */
const GuideVoiceContext = createContext<{ on: boolean; setOn: (on: boolean) => void }>({
  on: false,
  setOn: () => {},
})

export function GuideVoiceProvider({ children }: { children: ReactNode }) {
  const [on, setOnState] = useState(false)
  const setOn = useCallback((next: boolean) => {
    track('experiencia_voz', { prendida: next })
    if (!next) stopGuide()
    setOnState(next)
  }, [])
  const value = useMemo(() => ({ on, setOn }), [on, setOn])
  return <GuideVoiceContext.Provider value={value}>{children}</GuideVoiceContext.Provider>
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
    const unsubscribe = onSpeaking(setSpeaking)
    playLine(line)
    return () => {
      unsubscribe()
      stopGuide()
      setSpeaking(false)
    }
  }, [on, line])
  return on && speaking
}
