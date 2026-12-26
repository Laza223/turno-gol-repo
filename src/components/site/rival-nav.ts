// Las rutas de la barra de 4 pestañas y de las pantallas completas de RIVAL. La barra nueva es solo
// para `rivalV2` (jugador en la lista); las pantallas sin barra (`bare`) y el encabezado del celu
// (`rivalHead`) son iguales para todos.

/** La cancha: `/rival/p/<12 símbolos>` (los links de 8 son del tablón). */
const MATCHDAY_PATH = /^\/rival\/p\/[A-Za-z0-9]{12}$/

const under = (pathname: string, base: string) =>
  pathname === base || pathname.startsWith(`${base}/`)

/**
 * `full`: pantalla completa de RIVAL, con la barra en Marino eléctrico. `bare`: sin barra (el
 * partido y Armar, que tienen su propio pie). `null`: una pantalla del portal.
 */
export function rivalScreenMode(pathname: string): 'full' | 'bare' | null {
  if (MATCHDAY_PATH.test(pathname) || pathname === '/rival/armar') return 'bare'
  // El aviso tiene su propio pie ("Postularme").
  if (under(pathname, '/rival/aviso')) return 'bare'
  // Fundar, el escudo y el link para fichar tienen su propio pie.
  if (
    ['/rival/club/fundar', '/rival/club/escudo', '/rival/fichar'].some((p) => under(pathname, p))
  ) {
    return 'bare'
  }
  if (
    [
      '/rival/hoy',
      '/rival/avisos',
      '/rival/equipos',
      '/rival/fijos',
      '/rival/club',
      '/rival/perfil',
    ].some((p) => under(pathname, p))
  ) {
    return 'full'
  }
  return null
}

/**
 * El encabezado del celu en RIVAL, para todos: un solo logo, el de RIVAL. `own`: la pantalla ya trae
 * el suyo y no va el del portal. `swap`: el del portal muestra el logo de RIVAL. `null`: fuera de RIVAL.
 */
export function rivalHead(pathname: string): 'own' | 'swap' | null {
  if (rivalScreenMode(pathname)) return 'own'
  return under(pathname, '/rival') ? 'swap' : null
}

const isTeams = (p: string) =>
  ['/rival/equipos', '/rival/fijos', '/rival/club'].some((b) => under(p, b))

/** Tu Carta, la pestaña Perfil. */
export const isRivalProfilePath = (p: string) => under(p, '/rival/perfil')
export const isRivalTodayPath = (p: string) =>
  under(p, '/rival') && !isTeams(p) && !isRivalProfilePath(p)
export const isRivalTeamsPath = isTeams
