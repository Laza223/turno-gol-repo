/**
 * Reproductor de la voz del personaje. Cada frase es un archivo en `public/audios/guia/` con el
 * mismo texto que su globo (dicho, no leído: "23:40" se dice "las once y cuarenta").
 *
 * Un único elemento de audio para todas las frases, porque iOS solo deja reproducir sin un toque
 * de por medio a un elemento que ya sonó una vez desde un toque; el que lo destraba es el de
 * "Activar voz". Vive aparte de `guide-voice.tsx` para que ese archivo exporte solo componentes y
 * hooks (Fast Refresh).
 */
/** Una por archivo de `public/audios/guia/`: un test chequea que estén todas y que no sobre ninguna. */
export const GUIDE_LINES = [
  '00-hola',
  '03-abre',
  '04-cierra',
  '10-era-tuyo',
  '11-canchas',
  '12-fijo',
  '13-fijo-hora',
  '14-fijo-listo',
  '15-sos-nico',
  '16-elegi-hora',
  '17-es-tu-fijo',
  '18-no-tocaste',
  '19-se-bajo',
  '20-se-juega',
  '21-tu-casa',
  '22-faltas-vos',
] as const

export type GuideLine = (typeof GUIDE_LINES)[number]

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

export function playLine(line: GuideLine): void {
  const el = getPlayer()
  el.src = `/audios/guia/${line}.mp3`
  // Si el navegador no lo deja sonar, queda el globo escrito: no hay nada que avisar.
  void el.play().catch(() => {})
}

/** Corta la frase que esté sonando (al sonar el audio del dueño, al cambiar de pantalla o al apagar). */
export function stopGuide(): void {
  player?.pause()
}

/** Avisa cuándo empieza y termina de sonar una frase. Devuelve la baja. */
export function onSpeaking(listener: (speaking: boolean) => void): () => void {
  speakingListeners.add(listener)
  return () => {
    speakingListeners.delete(listener)
  }
}
