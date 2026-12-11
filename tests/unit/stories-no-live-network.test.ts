import { readFileSync, readdirSync } from 'node:fs'
import { resolve, join, relative, sep } from 'node:path'
import { describe, it, expect } from 'vitest'

const ROOT = resolve(__dirname, '../..')

/** Camina `src/` y devuelve los `.stories.tsx`, en paths relativos con `/`. */
function findStories(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) findStories(full, out)
    else if (entry.name.endsWith('.stories.tsx')) {
      out.push(relative(ROOT, full).split(sep).join('/'))
    }
  }
  return out
}

/**
 * Candado de la clase de bug que colgó `Stories (BLOCKING)` en CI (ver ci.yml,
 * job `stories-shards`): 6 archivos pedían tiles de OpenStreetMap o una foto de
 * Unsplash/un CDN propio de verdad — tráfico saliente real desde el runner,
 * sujeto a la latencia y al rate limiter de un tercero. Una suite cuyo tiempo
 * depende de eso es no-determinística por construcción.
 *
 * Para agregar una excepción hay que escribir el motivo acá — igual que
 * `stories-no-dangling-promise.test.ts`. Si el motivo es "la URL nunca se
 * fetchea de verdad" (namespace de XML, string dentro de un mock nunca
 * invocado, href de un link que la propia story deja inerte), es una excepción
 * válida. Si la URL SÍ termina en un `<img src>` o un `fetch` real, no lo es:
 * hay que reemplazarla por un `data:` URI.
 */
const ALLOWLIST: Record<string, string> = {
  'src/components/rival/PlayerPhotoField.stories.tsx':
    'http://www.w3.org/2000/svg es el namespace del <svg> del avatar de muestra, que viaja ' +
    'dentro de un data: URI — no se fetchea.',
  'src/app/(player)/rival/WelcomeCard.stories.tsx':
    'http://www.w3.org/2000/svg es el namespace del <svg> del avatar de muestra, que viaja ' +
    'dentro de un data: URI — no se fetchea.',
  'src/components/ui/image-uploader.stories.tsx':
    'http://www.w3.org/2000/svg es el namespace del <svg> del placeholder, no una URL ' +
    'que se fetchea.',
  'src/app/onboarding/listo/ShareActions.stories.tsx':
    'El link de wa.me se deja INERTE a propósito (comentario en el archivo): la story ' +
    'solo lee el atributo href, nunca lo clickea.',
  'src/app/reserva/[bookingId]/exito/RivalBridge.stories.tsx':
    'Las URLs solo van dentro del texto de los href a wa.me ("Avisarle al grupo" y "Pasar link"), ' +
    'que la story lee y nunca clickea.',
  'src/app/(player)/rival/cancha/[code]/matchday/MatchdayView.stories.tsx':
    '`shareUrl` y el mensaje del partido solo arman el href a wa.me de "Pasar al grupo" y el ' +
    'texto de `navigator.clipboard.writeText()`: la story los lee, nunca los fetchea ni clickea.',
  'src/app/reserva/[bookingId]/exito/BookingSuccessCard.stories.tsx':
    '`complexUrl` solo se arma dentro del texto del href de "Avisarle al grupo" (un wa.me que la ' +
    'story lee, nunca clickea); el link de Google Maps de "Cómo llegar" tampoco se sigue.',
  'src/components/dashboard/onboarding-checklist.stories.tsx':
    'appUrl solo alimenta `navigator.clipboard.writeText()` — nunca se fetchea ni se ' +
    'renderiza como recurso.',
  'src/components/public/ShareButton.stories.tsx':
    'url solo alimenta `navigator.clipboard.writeText()` (ShareButton.tsx) — nunca se ' +
    'fetchea ni se renderiza como recurso.',
  'src/app/(player)/mis-reservas/RefundContactPanel.stories.tsx':
    'El link de wa.me se deja INERTE, igual que en ShareActions: la story lee el atributo ' +
    'href para comprobar que el número quedó normalizado, y nunca lo clickea.',
  'src/app/(super-admin)/super-admin/tenants/[id]/_components/referral-link-panel.stories.tsx':
    'La URL de referidos se muestra en un <code> de texto plano y solo alimenta ' +
    '`navigator.clipboard.writeText()` (ver referral-link-panel.tsx) — igual que ' +
    'onboarding-checklist y ShareButton, nunca se fetchea ni se renderiza como recurso.',
  'src/app/(super-admin)/super-admin/tenants/[id]/_components/resumen-tab.stories.tsx':
    'El `action` mockeado de ReferralLinkPanel devuelve esa URL, que solo se usa como ' +
    'texto plano / clipboard (mismo motivo que referral-link-panel.stories.tsx) — nunca ' +
    'se fetchea ni se renderiza como recurso.',
  'src/components/dashboard/ReferralShareBanner.stories.tsx':
    'El link de wa.me se deja INERTE, igual que ShareActions/RefundContactPanel: la story ' +
    '`HrefDeWhatsapp` solo lee el atributo href para comprobar el mensaje armado, nunca lo ' +
    'clickea. La URL de referidos (`https://turnogol.app/r/...`) solo alimenta ' +
    '`navigator.clipboard.writeText()`, igual que referral-link-panel.stories.tsx.',
  'src/app/(admin)/settings/invitar/ReferralPanel.stories.tsx':
    'Mismo motivo que ReferralShareBanner.stories.tsx: la URL de referidos se muestra como ' +
    'texto y alimenta `navigator.clipboard.writeText()`, y el link de wa.me solo se lee ' +
    'por su atributo href — nunca se fetchea ni se renderiza como recurso.',
  'src/app/(super-admin)/super-admin/tenants/[id]/_components/assign-referrer-panel.stories.tsx':
    'La URL se tipea en un <input> de texto y se verifica con `toHaveBeenCalledWith` sobre ' +
    'el `action` mockeado — nunca se fetchea ni se renderiza como recurso, mismo motivo que ' +
    'referral-link-panel.stories.tsx.',
}

/** http(s) fuera de `data:`/`blob:` y de localhost/127.0.0.1. */
const LIVE_URL = /https?:\/\/(?!(?:localhost|127\.0\.0\.1)(?::\d+)?\/)[^\s'"`)]+/g

function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
}

describe('stories: ninguna URL de red real fuera de la allowlist', () => {
  const files = findStories(resolve(ROOT, 'src')).sort()

  it('encuentra archivos de stories (el glob no quedó vacío)', () => {
    expect(files.length).toBeGreaterThan(50)
  })

  for (const rel of files) {
    const norm = rel.replace(/\\/g, '/')
    const motivo = ALLOWLIST[norm]

    it(`${norm}${motivo ? ' (allowlist)' : ''}`, () => {
      const src = stripComments(readFileSync(resolve(ROOT, rel), 'utf8'))
      const matches = src.match(LIVE_URL) ?? []

      if (motivo) {
        // La allowlist no es un cajón: si el archivo ya no tiene ninguna URL
        // viva, la entrada sobra y hay que sacarla.
        expect(
          matches.length,
          `${norm} está en la allowlist pero ya no tiene URLs http(s)`,
        ).toBeGreaterThan(0)
        return
      }

      expect(
        matches,
        `${norm} tiene una URL http(s) real: ${matches.join(', ')}. Si un componente la ` +
          'renderiza en un <img src> o la fetchea, usá un data: URI. Si nunca se ejecuta ' +
          'de verdad, agregá el archivo a ALLOWLIST con el motivo escrito.',
      ).toEqual([])
    })
  }
})
