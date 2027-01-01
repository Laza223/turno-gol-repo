/**
 * B10 — toda página autenticada tiene que estar cubierta por un guard, y las
 * zonas solo-admin tienen que estar cubiertas por el guard de ADMIN.
 *
 * Por qué estático y no un test de runtime: parte de la cobertura no la da la
 * página, la da el layout que tiene encima. Eso funciona (Next corre el layout y
 * su `redirect()` aborta el render), pero es invisible desde el archivo de la
 * página. La protección es una propiedad del ÁRBOL, así que el chequeo también.
 *
 * Lo que este test frena, concretamente:
 *   1. Una página nueva bajo `(admin)`/`(player)`/`(super-admin)` en un lugar
 *      donde ningún layout guarda.
 *   2. `settings/layout.tsx` perdiendo su `requireAdminStaff()` — es lo que
 *      rebota al Encargado de Configuración.
 *   3. Un route group nuevo que nace público sin que nadie lo haya decidido:
 *      los públicos están enumerados a mano abajo.
 *   4. Una página nueva bajo `(admin)` que autentica a mano con
 *      `extractAuthUser` en vez de nombrar un guard de staff.
 *
 * El punto 4 se pudo apretar recién cuando el barrido de B10 dejó las 19 páginas
 * que leían `extractAuthUser` crudo pasando por `requireOperatorStaff` /
 * `requireAdminStaff`. Antes de eso la regla habría sido 19 tests rojos, así que
 * la versión anterior de este archivo aceptaba `extractAuthUser` como guard en
 * cualquier parte del árbol — y con eso una página admin nueva podía nacer sin
 * chequeo de rol y pasar igual.
 */
import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

const APP_DIR = join(process.cwd(), 'src', 'app')

/** Guards que cuentan como "esta rama del árbol está autenticada". */
const GUARD_PATTERNS = [
  'requireAdminStaff',
  'requireOperatorStaff',
  'requireSystemAdmin',
  'requireSeller',
  'extractAuthUser',
  'resolveImpersonatedStaffContext',
] as const

/**
 * Route groups públicos por diseño. `(public)` y `(business)` son el portal y
 * las páginas comerciales; `(auth)` es login/registro (guardarlo sería un
 * bucle); `reserva/` es el retorno de MercadoPago, que llega sin sesión; la
 * `page.tsx` de la raíz es el landing; `(experiencia)` es la experiencia de
 * venta para dueños, a la que se llega desde un anuncio y sin cuenta;
 * `(lanzamientos)` son las páginas de "Próximamente", estáticas y sin datos;
 * `jugador-del-dia` es el juego diario, que se juega sin cuenta.
 * Enumerados a mano a propósito: un grupo nuevo NO hereda esta excepción.
 */
const PUBLIC_ROOTS = [
  '(public)',
  '(business)',
  '(auth)',
  '(experiencia)',
  '(lanzamientos)',
  'jugador-del-dia',
  'para-jugadores',
  'reserva',
] as const
const PUBLIC_FILES = ['page.tsx'] as const

/**
 * Páginas que no se protegen con auth sino con el portón de no-producción: no
 * tienen usuario, directamente no deben EXISTIR en un deploy real.
 */
const MOCK_ONLY_ROOTS = ['mock-mp'] as const
const MOCK_GATE = 'computeMpMockEnabled'

/**
 * Zonas donde el rol `manager` (Encargado) no entra — CLAUDE.md, roles 026.
 * `analiticas` se suma el 2026-09-19: las métricas del negocio son del dueño.
 */
const ADMIN_ONLY_PREFIXES = [join('(admin)', 'settings'), join('(admin)', 'analiticas')] as const

/**
 * Guards que sí miran el rol contra `tenant_staff_members`. `extractAuthUser` NO
 * es uno: devuelve el usuario staff sin leer el rol (el claim del JWT está
 * hardcodeado en 'admin' y nunca es protección).
 *
 * `requireCajaContext` (`src/app/(admin)/caja/queries.ts`) entra porque envuelve
 * a `requireOperatorStaff` y le suma el día operativo — es el contexto compartido
 * de las 4 pantallas de Caja. Si alguien le saca el guard adentro, lo que se pone
 * rojo es el test de más abajo que verifica justamente eso.
 */
const STAFF_GUARDS = ['requireAdminStaff', 'requireOperatorStaff', 'requireCajaContext'] as const

/** El panel del complejo: acá el rol siempre existe, así que siempre se lee. */
const STAFF_TREE = '(admin)'

/**
 * Redirects de compatibilidad de la Fase 4 (renombres de rutas): no renderizan
 * nada, así que no tienen a quién autenticar. Enumerados a mano, mismo criterio
 * que `PUBLIC_ROOTS`: una página nueva NO hereda la excepción. El test de abajo
 * verifica que cada una siga siendo un redirect pelado, para que la lista no
 * sirva de tapadera de una pantalla real.
 */
const REDIRECT_STUBS = [
  join('(admin)', 'metricas', 'page.tsx'),
  join('(admin)', 'reportes', 'page.tsx'),
  join('(admin)', 'deudas', 'page.tsx'),
  // Se dio vuelta el 2026-09-10: la pantalla real es /canchas y el stub quedó
  // en settings, para los links viejos.
  join('(admin)', 'settings', 'canchas', 'page.tsx'),
  join('(admin)', 'staff', 'page.tsx'),
  join('(admin)', 'jugadores', 'deudas', 'page.tsx'),
  // Eliminación de "Caja del día": Cantina pasó a vivir en /caja (raíz) y
  // /caja/cantina quedó como redirect de compat para bookmarks del staff.
  join('(admin)', 'caja', 'cantina', 'page.tsx'),
  // Navegación del panel (2026-09-24): Vender se fue a Hoy y /caja quedó como
  // redirect a /caja/cuentas.
  join('(admin)', 'caja', 'page.tsx'),
  // Rediseño de Caja: Deudas y Devoluciones se fusionaron en /caja/cuentas —
  // son las dos direcciones de la misma pregunta. Sus componentes y Server
  // Actions siguen en esas carpetas; lo que quedó como redirect es la página.
  join('(admin)', 'caja', 'deudas', 'page.tsx'),
  join('(admin)', 'caja', 'devoluciones', 'page.tsx'),
  // Rediseño portal jugador (IA-RIVAL): /configuracion → /perfil y /mis-reservas → /hoy.
  join('(player)', 'configuracion', 'page.tsx'),
  join('(player)', 'mis-reservas', 'page.tsx'),
] as const

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) walk(full, out)
    else if (entry === 'page.tsx') out.push(full)
  }
  return out
}

function guardsIn(file: string): string[] {
  let source: string
  try {
    source = readFileSync(file, 'utf8')
  } catch {
    return []
  }
  return GUARD_PATTERNS.filter((g) => source.includes(g))
}

/**
 * Todos los guards que aplican a una página: los suyos más los de cada
 * `layout.tsx` por encima, hasta `src/app`.
 */
function guardChain(pageFile: string): string[] {
  const found = new Set(guardsIn(pageFile))
  let dir = join(pageFile, '..')
  for (;;) {
    for (const g of guardsIn(join(dir, 'layout.tsx'))) found.add(g)
    if (dir === APP_DIR) break
    dir = join(dir, '..')
  }
  return [...found]
}

const PAGES = walk(APP_DIR).map((f) => ({ file: f, rel: relative(APP_DIR, f) }))

describe('cadena de guards de las páginas', () => {
  it('hay páginas que analizar (control: si el walk se rompe, todo lo de abajo pasa vacío)', () => {
    expect(PAGES.length).toBeGreaterThan(30)
  })

  const esPublica = (rel: string) =>
    PUBLIC_ROOTS.some((r) => rel.startsWith(r + sep)) || PUBLIC_FILES.includes(rel as 'page.tsx')
  const esMock = (rel: string) => MOCK_ONLY_ROOTS.some((r) => rel.startsWith(r + sep))
  const esRedirectStub = (rel: string) => (REDIRECT_STUBS as readonly string[]).includes(rel)

  const protegidas = PAGES.filter(
    (p) => !esPublica(p.rel) && !esMock(p.rel) && !esRedirectStub(p.rel),
  )

  it.each(protegidas.map((p) => [p.rel, p.file]))(
    '%s está cubierta por algún guard',
    (_rel, file) => {
      expect(guardChain(file as string)).not.toHaveLength(0)
    },
  )

  const mockOnly = PAGES.filter((p) => esMock(p.rel))

  it('hay páginas mock-only que verificar', () => {
    expect(mockOnly.length).toBeGreaterThan(0)
  })

  it.each(mockOnly.map((p) => [p.rel, p.file]))(
    '%s está cerrada por el portón de no-producción, no solo por MP_MOCK_MODE',
    (_rel, file) => {
      // Leer `MP_MOCK_MODE` a secas NO alcanza y no es teórico: así estaba esta
      // página, más débil que sus propias Server Actions. Con la variable
      // filtrada a un deploy prod las actions devolvían 404 y la página
      // renderizaba, publicando datos de reservas cross-tenant leídos con el
      // pool BYPASSRLS. `computeMpMockEnabled` es el único que suma el chequeo
      // de runtime no-productivo.
      const source = readFileSync(file as string, 'utf8')
      expect(source).toContain(MOCK_GATE)
    },
  )

  const soloAdmin = PAGES.filter((p) => ADMIN_ONLY_PREFIXES.some((pre) => p.rel.startsWith(pre)))

  it('hay páginas solo-admin que verificar', () => {
    expect(soloAdmin.length).toBeGreaterThan(0)
  })

  it.each(soloAdmin.map((p) => [p.rel, p.file]))(
    '%s exige rol admin en su cadena',
    (_rel, file) => {
      // `extractAuthUser` NO alcanza: devuelve el usuario staff sin mirar el rol
      // (el claim del JWT está hardcodeado en 'admin' y nunca es protección).
      // Solo `requireAdminStaff` lee `tenant_staff_members` y rebota al manager.
      expect(guardChain(file as string)).toContain('requireAdminStaff')
    },
  )

  const delVendedor = PAGES.filter((p) => p.rel.startsWith('(seller)' + sep))

  it('hay páginas del vendedor que verificar', () => {
    expect(delVendedor.length).toBeGreaterThan(0)
  })

  it.each(delVendedor.map((p) => [p.rel, p.file]))(
    '%s exige el guard del vendedor en su propio archivo',
    (_rel, file) => {
      // El vendedor no es staff ni super admin: su única puerta es `requireSeller`
      // (flag + claim + fila activa). Se pide en la página misma, no solo en el layout.
      expect(guardsIn(file as string)).toContain('requireSeller')
    },
  )

  const stubs = PAGES.filter((p) =>
    REDIRECT_STUBS.includes(p.rel as (typeof REDIRECT_STUBS)[number]),
  )

  it('los redirects de compat existen (si alguien borra uno, la lista miente)', () => {
    expect(stubs.map((s) => s.rel).sort()).toEqual([...REDIRECT_STUBS].sort())
  })

  it.each(stubs.map((p) => [p.rel, p.file]))(
    '%s sigue siendo un redirect pelado, no una pantalla exenta de guard',
    (_rel, file) => {
      const source = readFileSync(file as string, 'utf8')
      expect(source).toMatch(/redirect\(|permanentRedirect\(/)
      // Sin JSX y sin tocar la base: si a alguno le crece contenido, deja de ser
      // un stub y tiene que salir de la lista y pasar por un guard.
      expect(source).not.toContain('withTenantContext')
      expect(source).not.toMatch(/return\s*\(/)
    },
  )

  const delPanel = PAGES.filter(
    (p) =>
      p.rel.startsWith(STAFF_TREE + sep) &&
      !REDIRECT_STUBS.includes(p.rel as (typeof REDIRECT_STUBS)[number]),
  )

  it('hay páginas del panel que verificar', () => {
    expect(delPanel.length).toBeGreaterThan(20)
  })

  it.each(delPanel.map((p) => [p.rel, p.file]))(
    '%s nombra un guard de staff en su PROPIO archivo',
    (_rel, file) => {
      // En su propio archivo y no en la cadena: heredarlo del layout alcanza para
      // estar protegido, pero deja la página sin decir con qué. El barrido de B10
      // dejó las 19 que leían `extractAuthUser` crudo pasando por un guard, y esta
      // regla es lo que impide que la 20ª nazca de nuevo así.
      const source = readFileSync(file as string, 'utf8')
      const encontrados = STAFF_GUARDS.filter((g) => source.includes(g))
      expect(
        encontrados,
        `usá requireOperatorStaff() o requireAdminStaff() en vez de extractAuthUser crudo`,
      ).not.toHaveLength(0)
    },
  )

  // Decisión 2026-10-22: en solo lectura (`suspended`) el panel se mira. El
  // guard rechaza por default, que es lo que necesitan las Server Actions, así
  // que una página que lo llama sin `allowReadOnly` rebota al complejo a
  // /reactivar en lugar de mostrarle sus datos.
  it.each(delPanel.map((p) => [p.rel, p.file]))('%s deja mirar en solo lectura', (_rel, file) => {
    const source = readFileSync(file as string, 'utf8')
    const llamadas = source.match(/await\s+require(?:Operator|Admin)Staff\([^)]*\)/g) ?? []
    for (const llamada of llamadas) {
      expect(llamada, 'falta { allowReadOnly: true }').toContain('allowReadOnly: true')
    }
  })

  it('requireCajaContext envuelve un guard de staff de verdad', () => {
    // Es el único indirecto que acepta STAFF_GUARDS: las 4 pantallas de Caja lo
    // nombran a él y no al guard. Sin este chequeo, vaciarlo dejaría a las cuatro
    // pasando el test de arriba sin ningún chequeo de rol detrás.
    const source = readFileSync(join(APP_DIR, '(admin)', 'caja', 'queries.ts'), 'utf8')
    // Con `allowReadOnly`: las 4 pantallas de Caja se miran en solo lectura.
    expect(source).toMatch(/await\s+requireOperatorStaff\(\{\s*allowReadOnly:\s*true\s*\}\)/)
    // La forma de LLAMADA, no la palabra: el docblock de arriba nombra
    // `extractAuthUser` justamente para contar que ya no se usa, y un
    // `toContain` pelado se pondría rojo por el comentario que lo explica.
    expect(source, 'volvió a autenticar a mano').not.toMatch(/await\s+extractAuthUser\(/)
  })
})

/**
 * Las Server Actions son la superficie donde esto importa MÁS que en las páginas:
 * **no pasan por `(admin)/layout.tsx`**, así que no heredan nada — ni el chequeo
 * de rol ni el hard-lock de lifecycle del tenant. Es el hallazgo R2 del ensayo
 * general, escrito en `guards.ts`: un tenant `blocked` por falta de pago podía
 * seguir moviendo caja invocando la action por POST directo.
 *
 * Por eso acá la regla es al revés que en las páginas: no "nombrá un guard" sino
 * **"no autentiques a mano"**, con una única excepción enumerada.
 */
describe('Server Actions del panel: nadie autentica a mano', () => {
  /**
   * `settings/equipo/actions.ts` tiene guard propio a propósito y está
   * documentado en su cabecera (fix 4 / M7 / ENS-26): `requireStaffTenant` para
   * la sesión, `assertActorIsAdmin` por rol —que las 4 actions llaman— y su
   * propio `STAFF_WRITE_BLOCKED_STATUSES`, que es MÁS amplio que el del guard
   * central. Reemplazarlo por `requireAdminStaffAction` perdería ese margen.
   */
  const ALLOWLIST = [join('(admin)', 'settings', 'equipo', 'actions.ts')] as const

  function walkActions(dir: string, out: string[] = []): string[] {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry)
      if (statSync(full).isDirectory()) walkActions(full, out)
      else if (entry === 'actions.ts') out.push(full)
    }
    return out
  }

  const ACTIONS = walkActions(join(APP_DIR, STAFF_TREE))
    .map((f) => ({ file: f, rel: relative(APP_DIR, f) }))
    .filter((a) => !ALLOWLIST.includes(a.rel as (typeof ALLOWLIST)[number]))

  it('hay actions que analizar (control: si el walk se rompe, todo pasa vacío)', () => {
    expect(ACTIONS.length).toBeGreaterThan(5)
  })

  it('la excepción de equipo/actions.ts sigue teniendo su propio guard de rol', () => {
    const source = readFileSync(join(APP_DIR, ...ALLOWLIST[0].split(sep)), 'utf8')
    expect(source).toContain('assertActorIsAdmin')
    expect(source).toContain('STAFF_WRITE_BLOCKED_STATUSES')
  })

  it.each(ACTIONS.map((a) => [a.rel, a.file]))(
    '%s no llama extractAuthUser a mano',
    (_rel, file) => {
      const source = readFileSync(file as string, 'utf8')
      // Forma de LLAMADA, no la palabra: varios docblocks la nombran para contar
      // que ya no se usa.
      expect(
        source,
        'una Server Action no hereda el guard del layout: usá requireOperatorStaff() / requireAdminStaffAction()',
      ).not.toMatch(/await\s+extractAuthUser\(/)
    },
  )
})
