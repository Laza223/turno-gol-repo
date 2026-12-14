import type { Decorator, Preview } from '@storybook/nextjs-vite'
import { useEffect } from 'react'
import { configure } from 'storybook/test'
import { ThemeProvider as NextThemeProvider } from 'next-themes'
import { TooltipProvider } from '@/components/ui/tooltip'
import { Toaster } from '@/components/ui/toaster'
import { useToast } from '@/hooks/use-toast'
import { clearChargeAttempts } from '@/components/booking/slot-panel/unconfirmed-charges'
import { withFetch } from './decorators/with-fetch'
import { withOfflineTiles } from './decorators/with-offline-tiles'
import '../src/app/globals.css'
import { SeasonDefs } from '@/components/season/season-defs'

/**
 * El default de `findBy*` / `waitFor` en testing-library es 1000ms. Varios diálogos
 * de la app entran por `next/dynamic` (InviteStaffDialog, AbonadoDialogs,
 * RegisterMovementModal, ConfirmDialog, CourtForm): con la suite entera corriendo,
 * el chunk tarda varios segundos y el `findBy` se rinde antes.
 *
 * Se manifestaba como flake —un test distinto en rojo en cada corrida— pero no era
 * azar: era un límite temporal que a veces se ganaba y a veces se perdía. Se sube acá,
 * en un solo lugar, en vez de parchear `{ timeout: N }` story por story (que es lo que
 * ya falló dos veces: siempre queda una sin parchear).
 *
 * Va junto con `testTimeout: 30_000` en vitest.storybook.config.ts — el test tiene que
 * poder esperar MÁS que sus propias assertions, o la carrera está perdida de arranque.
 */
configure({ asyncUtilTimeout: 15_000 })

/**
 * Reloj congelado: sábado 14-mar-2026, 15:30 ART (UTC-3). Elegido para que la
 * grilla muestre una tarde de sábado llena.
 *
 * Se congelan SOLO `Date.now()` y `new Date()` sin argumentos. `new Date(iso)` y
 * todos los timers quedan reales, así que:
 *   - useArtNow()/computeArtNow() devuelven un instante estable (isSlotPast en la grilla)
 *   - BookingCard renderiza siempre la misma cuenta regresiva
 *   - waitFor() de testing-library usa setTimeout real para su deadline, no
 *     Date.now() → los `play` no se cuelgan
 */
export const FROZEN_NOW = new Date('2026-03-14T18:30:00.000Z')

const RealDate = Date
class FrozenDate extends RealDate {
  constructor(...args: ConstructorParameters<typeof Date>) {
    super(...(args.length === 0 ? [FROZEN_NOW.getTime()] : args))
  }
  static override now(): number {
    return FROZEN_NOW.getTime()
  }
}
globalThis.Date = FrozenDate as DateConstructor

/**
 * El tema se aplica por DOS mecanismos, y los dos hacen falta:
 *
 * 1. La clase `.dark` (en <html> y en un wrapper): globals.css scopea ~300 líneas
 *    de recipes bajo `.dark` (.card-premium, .page-header-band, .player-hero-band,
 *    .reserva-*, .skeleton). Son selectores DESCENDIENTES, así que el wrapper solo
 *    alcanza — y es lo que permite que Docs mode muestre light y dark en un iframe.
 * 2. El contexto de next-themes: los componentes que leen `useTheme()`
 *    (AdminThemeMenu, ThemeToggle, PricingGrid) deciden con el valor del
 *    contexto, no con la clase CSS. Sin el provider muestran el tema claro
 *    aunque el resto esté oscuro.
 */
const withTheme: Decorator = (Story, ctx) => {
  const theme = (ctx.globals['theme'] as 'light' | 'dark' | undefined) ?? 'light'

  useEffect(() => {
    const root = document.documentElement
    root.classList.toggle('dark', theme === 'dark')
    root.style.colorScheme = theme
    root.lang = 'es-AR'
  }, [theme])

  return (
    <NextThemeProvider
      attribute="class"
      forcedTheme={theme}
      enableSystem={false}
      disableTransitionOnChange
    >
      <TooltipProvider delayDuration={0}>
        <div className={theme}>
          <Story />
          <Toaster />
          <ToastReaper storyId={ctx.id} />
        </div>
      </TooltipProvider>
    </NextThemeProvider>
  )
}

/**
 * src/hooks/use-toast.ts guarda los toasts en un store a nivel de módulo, así que
 * sobreviven al cambio de story. `dismiss` pide un id (no hay dismiss-all) → barrer.
 */
function ToastReaper({ storyId }: { storyId: string }) {
  const { toasts, dismiss } = useToast()
  useEffect(() => {
    toasts.forEach((t) => dismiss(t.id))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storyId])
  return null
}

/**
 * En el runner headless el reduced-motion se fuerza de verdad (browser.viewport +
 * emulateMedia). Acá es un toggle para que las stories de animación sigan siendo
 * demostrables en la UI de dev.
 */
const withMotion: Decorator = (Story, ctx) => {
  const motion = ctx.globals['motion'] as string | undefined
  useEffect(() => {
    document.documentElement.classList.toggle('sb-reduce-motion', motion === 'reduce')
  }, [motion])
  return <Story />
}

/**
 * Navidad 2026 (`src/shared/season/navidad.ts`): en la app la prende el script de arranque
 * según la fecha; acá es un toggle, apagado por defecto para que las fotos y axe no cambien
 * con el calendario. Una story puede fijarla con `globals: { season: 'navidad' }`.
 */
function SeasonSync({ season }: { season: string | undefined }) {
  useEffect(() => {
    if (season === 'navidad') document.documentElement.setAttribute('data-season', 'navidad')
    else document.documentElement.removeAttribute('data-season')
  }, [season])
  return <SeasonDefs />
}

const withSeason: Decorator = (Story, ctx) => (
  <>
    <SeasonSync season={ctx.globals['season'] as string | undefined} />
    <Story />
  </>
)

/**
 * El modal propio del permiso de push (decisión 2026-11-16) se abre solo la primera
 * vez que se llega al panel o al portal sin avisos, y el navegador de Storybook
 * nunca está suscripto. Sin esto, la primera story con `AdminLayoutShell` de cada
 * navegador abría el modal, que esconde el resto con `aria-hidden`, y la story ya no
 * encontraba sus botones (rojo intermitente en Analiticas › Mes En Curso). Se marca
 * como visto antes de cada story; las stories del propio modal lo limpian en su
 * `beforeEach`, que corre después de este. Mismo criterio que los fixtures e2e.
 */
const PUSH_MODAL_STATUSES = ['unsupported', 'install_required', 'denied', 'unsubscribed']
function markPushModalSeen() {
  for (const audience of ['', ':player'])
    for (const status of PUSH_MODAL_STATUSES)
      localStorage.setItem(`turnogol:notif-modal-seen${audience}:${status}`, '1')
}

/**
 * Storybook 10.6.5 (`runStory`) pausa las animaciones con un `<style>` antes de correr
 * axe y lo saca recién después, sin `try/finally`: si axe falla, el estilo queda en
 * `<head>` para el resto del archivo. Ninguna animación termina y las stories
 * siguientes que esperan `animation.finished` o el cierre de una hoja dan timeout a
 * los 30s, como si fueran fallas aparte. El estilo no trae id ni atributo: se lo
 * reconoce por su texto. Si Storybook cambia ese CSS, esto deja de encontrarlo; si
 * agrega el `try/finally`, se puede borrar.
 */
const STORYBOOK_PAUSE_CSS =
  /^\s*\*, \*:before, \*:after \{[^}]*animation-play-state: paused !important;[^}]*\}\s*$/

function dropLeakedPauseStyle() {
  for (const style of Array.from(document.head.querySelectorAll('style')))
    if (STORYBOOK_PAUSE_CSS.test(style.textContent ?? '')) style.remove()
}

const preview: Preview = {
  decorators: [withFetch, withOfflineTiles, withMotion, withSeason, withTheme],
  // `clearChargeAttempts`: el registro de cobros sin resolver vive fuera de React; sin
  // vaciarlo, el cobro en duda de una story traba el mismo turno en la siguiente.
  beforeEach: [dropLeakedPauseStyle, markPushModalSeen, clearChargeAttempts],

  globalTypes: {
    theme: {
      description: 'Tema (next-themes + clase .dark)',
      // `STORYBOOK_THEME=dark` corre TODA la suite en oscuro (`pnpm test:storybook:dark`).
      // Hasta 2026-08-21 no había forma de hacerlo y ninguna story corría en dark, así
      // que axe —el único lugar del repo que mide contraste— venía midiendo medio design
      // system: la barrida en oscuro encontró 81 stories rojas de una. Una story puede
      // fijar su tema con `globals: { theme: 'dark' }` y este default no la pisa.
      defaultValue: process.env['STORYBOOK_THEME'] === 'dark' ? 'dark' : 'light',
      toolbar: {
        icon: 'circlehollow',
        items: [
          { value: 'light', title: 'Claro' },
          { value: 'dark', title: 'Oscuro' },
        ],
        dynamicTitle: true,
      },
    },
    season: {
      description: 'Temporada (Navidad 2026)',
      defaultValue: 'off',
      toolbar: {
        icon: 'star',
        items: [
          { value: 'off', title: 'Sin temporada' },
          { value: 'navidad', title: 'Navidad' },
        ],
        dynamicTitle: true,
      },
    },
    motion: {
      description: 'prefers-reduced-motion',
      defaultValue: 'auto',
      toolbar: {
        icon: 'lightning',
        items: [
          { value: 'auto', title: 'Animaciones on' },
          { value: 'reduce', title: 'Reduced motion' },
        ],
        dynamicTitle: true,
      },
    },
  },

  parameters: {
    layout: 'centered',

    // App Router. Obligatorio para cualquier componente que importe next/navigation.
    // Override por story: parameters.nextjs.navigation = { pathname, query }
    nextjs: { appDirectory: true },

    controls: {
      expanded: true,
      matchers: { color: /(background|color)$/i, date: /Date$/i },
    },

    a11y: {
      // DESIGN.md apunta a WCAG AA en los dos temas. Las violaciones rompen el runner, no se avisan.
      test: 'error',
    },

    // El decorator de tema es dueño de la superficie (bg-background). Un backgrounds
    // addon encima solo taparía el token real.
    backgrounds: { disable: true },

    viewport: {
      options: {
        'mobile-small': { name: 'mobile-small', styles: { width: '360px', height: '800px' } },
        'mobile-primary': { name: 'mobile-primary', styles: { width: '393px', height: '851px' } },
        tablet: { name: 'tablet', styles: { width: '768px', height: '1024px' } },
        laptop: { name: 'laptop', styles: { width: '1366px', height: '768px' } },
        desktop: { name: 'desktop', styles: { width: '1440px', height: '900px' } },
        'desktop-large': { name: 'desktop-large', styles: { width: '1920px', height: '1080px' } },
      },
    },

    options: {
      storySort: {
        order: [
          'Design System',
          ['Tokens', 'Button', 'Badge', 'Input', 'Label'],
          'Patterns',
          'Booking',
          'Admin',
          'Player',
          'Public',
          'Onboarding',
          'Auth',
        ],
      },
    },
  },

  tags: ['autodocs'],
}

export default preview
