/** Lo que muestra el turno en la pantalla bloqueada. Textos ya armados: el widget no calcula nada. */
export type MatchLiveProps = {
  venue: string
  court: string
  time: string
  /** Inicio del turno en milisegundos, para la cuenta regresiva. */
  startsAtMs: number
}

export type MatchLive = {
  start: (props: MatchLiveProps) => Promise<string>
  stop: () => Promise<void>
  /** Avisa cada token que permite iniciarlo desde el servidor. Devuelve cómo dejar de escuchar. */
  onRemoteStartToken: (listener: (token: string) => void) => () => void
}
