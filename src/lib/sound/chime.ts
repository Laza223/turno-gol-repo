/**
 * Sonido corto de "entró una reserva": dos notas suaves generadas con Web Audio,
 * sin archivo que descargar. Igual para todos los complejos y sin opción para
 * apagarlo (decisión del dueño, 2026-12-06).
 *
 * El navegador solo deja sonar después de que la persona tocó algo en la
 * página; en el mostrador eso pasa siempre. Si todavía no tocó nada, el
 * `resume()` falla y no suena: el cartel igual queda en pantalla.
 */
let ctx: AudioContext | null = null

function getContext(): AudioContext | null {
  if (typeof window === 'undefined') return null
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctor) return null
  ctx ??= new Ctor()
  return ctx
}

function note(audio: AudioContext, freq: number, start: number, length: number): void {
  const osc = audio.createOscillator()
  const gain = audio.createGain()
  osc.type = 'sine'
  osc.frequency.value = freq
  gain.gain.setValueAtTime(0.0001, start)
  gain.gain.exponentialRampToValueAtTime(0.18, start + 0.02)
  gain.gain.exponentialRampToValueAtTime(0.0001, start + length)
  osc.connect(gain).connect(audio.destination)
  osc.start(start)
  osc.stop(start + length + 0.02)
}

export async function playNewBookingChime(): Promise<void> {
  try {
    const audio = getContext()
    if (!audio) return
    if (audio.state === 'suspended') await audio.resume()
    if (audio.state !== 'running') return
    const t = audio.currentTime
    note(audio, 880, t, 0.18)
    note(audio, 1318.5, t + 0.14, 0.28)
  } catch {
    // Sin permiso para sonar o sin Web Audio: el cartel alcanza.
  }
}
