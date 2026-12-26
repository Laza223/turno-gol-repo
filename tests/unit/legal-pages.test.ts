import { describe, expect, it } from 'vitest'
import { isValidElement, type ReactElement, type ReactNode } from 'react'

import PrivacidadPage, { metadata as privacyMetadata } from '@/app/(public)/privacidad/page'
import TerminosPage, { metadata as termsMetadata } from '@/app/(public)/terminos/page'
import SiteFooter from '@/components/site/SiteFooter'

/**
 * The vitest environment is `node` (see vitest.config.ts) and the project does not
 * ship with @testing-library/react or jsdom. To avoid adding new dependencies we
 * exercise these server components at the JSX tree level: invoke the component
 * function and walk the returned React element tree looking for the props we care
 * about. This is enough to catch import regressions, metadata typos and
 * accidental removal of the legal links.
 */

type ReactNodeLike =
  | ReactElement
  | string
  | number
  | boolean
  | null
  | undefined
  | Iterable<ReactNodeLike>

function walkAll(
  node: ReactNodeLike,
  onElement: (el: ReactElement) => void,
  onLeaf: (leaf: string | number) => void,
): void {
  if (node === null || node === undefined || typeof node === 'boolean') return
  if (typeof node === 'string' || typeof node === 'number') {
    onLeaf(node)
    return
  }
  if (Array.isArray(node)) {
    for (const child of node) walkAll(child as ReactNodeLike, onElement, onLeaf)
    return
  }
  if (isValidElement(node)) {
    onElement(node)
    const children = (node.props as { children?: ReactNode }).children
    if (children !== undefined) walkAll(children as ReactNodeLike, onElement, onLeaf)
  }
}

function collectHrefs(root: ReactElement): string[] {
  const hrefs: string[] = []
  walkAll(
    root,
    (el) => {
      const props = el.props as { href?: unknown }
      if (typeof props.href === 'string') hrefs.push(props.href)
    },
    () => {},
  )
  return hrefs
}

function collectText(root: ReactElement): string {
  let buf = ''
  walkAll(
    root,
    () => {},
    (leaf) => {
      buf += ` ${leaf}`
    },
  )
  return buf
}

describe('privacy page', () => {
  it('exports metadata with the expected title and description', () => {
    // El título es solo la parte específica; el template del root layout añade " · TurnoGol".
    expect(privacyMetadata.title).toBe('Política de Privacidad')
    expect(privacyMetadata.description).toMatch(/Ley 25\.326/)
  })

  it('renders a React element tree', () => {
    const tree = PrivacidadPage()
    expect(isValidElement(tree)).toBe(true)
  })

  it('mentions key compliance concepts in the rendered text', () => {
    const text = collectText(PrivacidadPage())
    expect(text).toMatch(/ARCO/)
    expect(text).toMatch(/AAIP/)
    expect(text).toMatch(/Mercado Pago/)
    expect(text).toMatch(/Supabase/)
    expect(text).toMatch(/privacidad@turnogol\.app/)
  })

  it('usa los plazos de la Ley 25.326 (arts. 14 y 16)', () => {
    const text = collectText(PrivacidadPage()).replace(/\s+/g, ' ')
    expect(text).toMatch(/Plazo de respuesta: 10 días corridos/)
    expect(text).not.toMatch(/10 días hábiles/)
    expect(text.match(/Plazo: 5 días hábiles/g)).toHaveLength(2)
  })

  it('no cita la norma derogada ni afirma una inscripción sin confirmar', () => {
    for (const page of [PrivacidadPage(), TerminosPage()]) {
      const text = collectText(page).replace(/\s+/g, ' ')
      expect(text).not.toMatch(/11\/2006/)
      expect(text).toMatch(/medidas de seguridad que exige la normativa vigente de la AAIP/)
    }
    expect(collectText(PrivacidadPage())).not.toMatch(/en trámite|inscripción/i)
  })

  it('explica qué pasa con los datos de RIVAL', () => {
    const tree = PrivacidadPage()
    const text = collectText(tree).replace(/\s+/g, ' ')
    expect(text).toMatch(/9\. RIVAL/)
    expect(text).toMatch(/Tu foto de perfil, si subiste una/)
    expect(text).toMatch(
      /Lo del partido lo ve cualquiera que tenga el link y una cuenta de TurnoGol/,
    )
    expect(text).toMatch(/comparamos el nombre de la reserva con el de tu cuenta/)
    expect(collectHrefs(tree)).toContain('/rival/reglas')
  })

  it('dice cómo bajar los datos y cómo eliminar la cuenta', () => {
    const tree = PrivacidadPage()
    expect(collectText(tree)).toMatch(/Descargar mis datos/)
    expect(collectHrefs(tree)).toContain('/eliminar-cuenta')
  })
})

describe('terms page', () => {
  it('exports metadata with the expected title and description', () => {
    expect(termsMetadata.title).toBe('Términos y Condiciones')
    expect(termsMetadata.description).toMatch(/TurnoGol/)
  })

  it('renders a React element tree', () => {
    const tree = TerminosPage()
    expect(isValidElement(tree)).toBe(true)
  })

  it('mentions the core legal concepts in the rendered text', () => {
    const text = collectText(TerminosPage())
    expect(text).toMatch(/intermediario/i)
    expect(text).toMatch(/Mercado Pago/)
    expect(text).toMatch(/mayor(es)? de 18/i)
    expect(text).toMatch(/Ciudad Autónoma de Buenos Aires/)
    expect(text).toMatch(/ARCA/)
  })

  it('suma RIVAL y la comparación del nombre de la reserva', () => {
    const tree = TerminosPage()
    const text = collectText(tree).replace(/\s+/g, ' ')
    expect(text).toMatch(/TurnoGol no cobra, no reserva la cancha y no responde/)
    expect(text).toMatch(/forman parte de estos términos/)
    expect(text).toMatch(/comparar el nombre de una reserva con el de una cuenta de jugador/)
    expect(collectHrefs(tree)).toContain('/rival/reglas')
  })
})

describe('SiteFooter (legal links)', () => {
  it('renders links to /privacidad and /terminos', () => {
    const tree = SiteFooter()
    expect(isValidElement(tree)).toBe(true)
    const hrefs = collectHrefs(tree)
    expect(hrefs).toContain('/privacidad')
    expect(hrefs).toContain('/terminos')
  })

  it('renders the expected anchor labels', () => {
    const text = collectText(SiteFooter())
    expect(text).toMatch(/Privacidad/)
    expect(text).toMatch(/Términos/)
  })

  it('separa los destinos de jugadores y complejos de los canales de contacto', () => {
    const tree = SiteFooter()
    const text = collectText(tree)
    for (const label of [
      'Jugadores',
      'Complejos',
      'Contacto',
      'Buscar canchas',
      'Sumá tu complejo',
    ]) {
      expect(text).toMatch(label)
    }
    const hrefs = collectHrefs(tree)
    for (const href of ['/explorar', '/para-complejos', '/precios', '/blog', '#top']) {
      expect(hrefs).toContain(href)
    }
  })

  it('renders the brand via the Logo component', () => {
    // La marca pasó de texto plano a <Logo>; el walker no expande componentes
    // función, así que verificamos la presencia del elemento Logo en el árbol.
    let hasLogo = false
    walkAll(
      SiteFooter(),
      (el) => {
        const type = el.type as { name?: string }
        if (typeof el.type === 'function' && type.name === 'Logo') hasLogo = true
      },
      () => {},
    )
    expect(hasLogo).toBe(true)
  })
})
