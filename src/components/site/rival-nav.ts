// Reglas únicas de navegación y cromo para las rutas del jugador y RIVAL (IA-RIVAL.md §2).
// Una sola configuración para todos los jugadores, sin allowlist ni bifurcación por club.

/** La cancha: `/rival/p/<12 símbolos>` (los links de 10 son de v1 en compatibilidad pasiva). */
const MATCHDAY_PATH = /^\/rival\/p\/[A-Za-z0-9]{12}$/

/** Aviso "Se busca" publicado por un complejo: `/<slug>/se-busca/<id>`. */
const COMPLEX_MATCH_CALL_PATH = /^\/[^/]+\/se-busca(?:\/|$)/

const under = (pathname: string, base: string) =>
  pathname === base || pathname.startsWith(`${base}/`)

/**
 * `full`: pantalla completa todavía en Dark Stadium durante la transición de fases (con barra
 * inferior fija). `bare`: pantalla enfocada sin barra inferior (dock propio). `null`: pantalla del
 * portal de vidrio.
 */
export function rivalScreenMode(pathname: string): 'full' | 'bare' | null {
  if (
    MATCHDAY_PATH.test(pathname) ||
    pathname === '/rival/armar' ||
    under(pathname, '/rival/aviso') ||
    under(pathname, '/rival/fijos') ||
    ['/rival/club/fundar', '/rival/club/escudo', '/rival/fichar'].some((p) => under(pathname, p))
  ) {
    return 'bare'
  }
  if (
    ['/hoy', '/rival/hoy', '/rival/avisos', '/rival/equipos', '/rival/club', '/rival/perfil'].some(
      (p) => under(pathname, p),
    )
  ) {
    return 'full'
  }
  return null
}

/**
 * El encabezado del celu en RIVAL: `own` = la pantalla ya dibuja su propio cabezal y se oculta el
 * del portal; `swap` = el del portal muestra el sello de RIVAL; `null` = cabecera TurnoGol normal.
 */
export function rivalHead(pathname: string): 'own' | 'swap' | null {
  if (rivalScreenMode(pathname)) return 'own'
  return under(pathname, '/rival') ? 'swap' : null
}

/** Rutas enfocadas fuera de RIVAL que también ocultan la barra inferior mobile (IA-RIVAL §2.2). */
export function isFocusedNoNavPath(pathname: string): boolean {
  if (COMPLEX_MATCH_CALL_PATH.test(pathname)) return true
  return [
    '/suspended',
    '/reactivar',
    '/ingresar',
    '/verify',
    '/aceptar-terminos',
    '/eliminar-cuenta',
  ].some((p) => under(pathname, p))
}

export const isTodayPath = (p: string) =>
  under(p, '/hoy') || under(p, '/rival/hoy') || under(p, '/mis-reservas') || under(p, '/reserva')

export const isCanchasPath = (p: string) => p === '/' || under(p, '/explorar')

export const isProfilePath = (p: string) =>
  under(p, '/perfil') ||
  under(p, '/configuracion') ||
  under(p, '/rival/perfil') ||
  under(p, '/eliminar-cuenta')

export const isRivalBoardPath = (p: string) =>
  under(p, '/rival') && !isTodayPath(p) && !isProfilePath(p)
