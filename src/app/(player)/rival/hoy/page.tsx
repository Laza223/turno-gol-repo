import { permanentRedirect } from 'next/navigation'

/** `/rival/hoy` migró a `/hoy` como pestaña principal del jugador (IA-RIVAL.md §1.3). */
export default function RivalHoyRedirect() {
  permanentRedirect('/hoy')
}
