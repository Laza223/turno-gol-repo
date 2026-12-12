import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/**
 * Un `loading.tsx` en estas rutas vuelve a esconder el contenido: la respuesta sale con el
 * esqueleto y lo real queda en un `<div hidden>` que solo acomoda el JavaScript. Casi todos los
 * bots de las IAs leen sin ejecutarlo, así que no ven ni el nombre del complejo (tarea 1.9 de
 * `docs/seo/04-hoja-de-ruta.md`). Un `<Suspense>` alrededor del contenido hace lo mismo.
 */
const PUBLIC_PAGES = ['src/app/(public)/explorar', 'src/app/(public)/[slug]/(perfil)'] as const

// Los boundaries de un segmento cubren todo lo que cuelga debajo: también cuentan los de arriba.
const COVERING_SEGMENTS = ['src/app', 'src/app/(public)', 'src/app/(public)/[slug]'] as const

describe('páginas que leen los buscadores', () => {
  it.each(PUBLIC_PAGES)('%s existe (si se mueve, actualizar esta lista)', (dir) => {
    expect(existsSync(`${dir}/page.tsx`)).toBe(true)
  })

  it.each([...COVERING_SEGMENTS, ...PUBLIC_PAGES])('%s no tiene loading.tsx', (dir) => {
    expect(existsSync(`${dir}/loading.tsx`)).toBe(false)
  })
})
