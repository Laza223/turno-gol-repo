/**
 * Navidad 2026: TurnoGol se viste de fiesta (gorro en el logo, luces en la home, saludo en Hoy)
 * del 8/12 al 6/1 inclusive, en hora argentina. El 7/1 a las 00:00 ART desaparece solo.
 *
 * Decisión del dueño del 2026-12-14 (`docs/decisions/2026-12-14-navidad-2026.md`): solo esta
 * vez. Para prenderla otro año se cambian estas dos fechas, después de mirar que el gorro siga
 * calzando con el logo y las pantallas de ese momento.
 *
 * Quién decide si se ve: el NAVEGADOR de cada visitante, con `NAVIDAD_BOOT_SCRIPT` (lo corre
 * `app/layout.tsx` antes de pintar). No el servidor: la home es ISR y `/para-complejos`, el blog
 * y los legales se arman en el deploy, así que una decisión del servidor quedaría horneada
 * hasta el próximo deploy, aunque ya sea enero. El script pone `data-season="navidad"` en
 * `<html>` y la decoración (siempre renderizada, con la clase `season-only`) se ve solo con ese
 * atributo (`globals.css`).
 */

/** Primer día con decoración (ART, inclusive). */
const NAVIDAD_FROM = '2026-12-08'
/** Último día con decoración (ART, inclusive): Reyes. */
const NAVIDAD_UNTIL = '2027-01-06'

/** Cookie que pisa la fecha: `on` la muestra siempre, `off` nunca. La setea `?temporada=on|off`. */
const NAVIDAD_COOKIE = 'tg_temporada'

/** ¿El día operativo/calendario ART `artDate` (YYYY-MM-DD) está dentro de la temporada? */
export function isNavidad(artDate: string): boolean {
  return artDate >= NAVIDAD_FROM && artDate <= NAVIDAD_UNTIL
}

/**
 * Saludo de TurnoGol para el panel, solo en los cuatro días que importan. `null` el resto.
 * Lo decide el servidor (el panel es dinámico, por request) y además va dentro de `season-only`,
 * así la cookie `off` y las pruebas automáticas también lo apagan.
 */
export function navidadGreeting(artDate: string): string | null {
  if (!isNavidad(artDate)) return null
  const monthDay = artDate.slice(5)
  if (monthDay === '12-24' || monthDay === '12-25') {
    return '¡Feliz Navidad! Gracias por sumarte a TurnoGol este año.'
  }
  if (monthDay === '12-31' || monthDay === '01-01') {
    return '¡Feliz año nuevo! Que el que viene llegue con la cancha llena.'
  }
  return null
}

/**
 * La misma decisión que `NAVIDAD_BOOT_SCRIPT`, como función (la usa `SeasonGate` para volver a
 * poner la marca si React rearma el documento). Pura: recibe el reloj y lo que lee del navegador.
 */
export function navidadOnInBrowser(opts: {
  nowMs: number
  search: string
  cookie: string
  webdriver: boolean
}): boolean {
  const q = /[?&]temporada=(on|off)(?:&|$)/.exec(opts.search)
  const c = new RegExp(`(?:^|; )${NAVIDAD_COOKIE}=(on|off)(?:;|$)`).exec(opts.cookie)
  const forced = q ? q[1] : c ? c[1] : null
  if (forced) return forced === 'on'
  if (opts.webdriver) return false
  return isNavidad(new Date(opts.nowMs - 3 * 60 * 60 * 1000).toISOString().slice(0, 10))
}

/**
 * El script que corre al principio del `<body>`, antes de pintar. Sin imports ni dependencias: es texto.
 *  1. `?temporada=on|off` en la URL guarda la cookie por 30 días (para verlo fuera de fecha o
 *     apagarlo en un navegador).
 *  2. Con cookie, manda la cookie.
 *  3. Sin cookie: apagado en navegadores automatizados (`navigator.webdriver`, Playwright) para
 *     que la regresión visual y los e2e no cambien con la fecha; si no, la fecha de hoy en ART
 *     (UTC-3 fijo, igual que `artTodayStr`).
 */
export const NAVIDAD_BOOT_SCRIPT = `(function(){try{var q=/[?&]temporada=(on|off)(?:&|$)/.exec(location.search);if(q)document.cookie='${NAVIDAD_COOKIE}='+q[1]+';path=/;max-age=2592000;samesite=lax';var c=/(?:^|; )${NAVIDAD_COOKIE}=(on|off)(?:;|$)/.exec(document.cookie);var f=q?q[1]:c?c[1]:null;var t=new Date(Date.now()-108e5).toISOString().slice(0,10);var on=f?f==='on':!navigator.webdriver&&t>='${NAVIDAD_FROM}'&&t<='${NAVIDAD_UNTIL}';if(on)document.documentElement.setAttribute('data-season','navidad')}catch(e){}})()`
