import type { Metadata, Viewport } from 'next'
import { Inter, Archivo } from 'next/font/google'
import './globals.css'
import { Toaster } from '@/components/ui/toaster'
import { SITE_URL, SITE_NAME, SITE_LOCALE, DEFAULT_OG_IMAGE } from '@/lib/seo/metadata'
import { WebVitalsReporter } from '@/components/perf/WebVitalsReporter'
import { SiteAnalytics } from '@/components/analytics/SiteAnalytics'
import ThemeProvider from '@/components/theme/ThemeProvider'
import NextTopLoader from 'nextjs-toploader'
import { NAVIDAD_BOOT_SCRIPT } from '@/shared/season/navidad'
import { SeasonDefs } from '@/components/season/season-defs'
import { SeasonGate } from '@/components/season/SeasonGate'

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
})

// Con el eje de ancho: el portal de vidrio estira los titulares al 104 % (dirección §3.5).
const archivo = Archivo({
  subsets: ['latin'],
  axes: ['wdth'],
  variable: '--font-archivo',
  display: 'swap',
})

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: SITE_NAME, template: `%s · ${SITE_NAME}` },
  description: 'Sistema de reservas online y gestión para complejos de fútbol en Argentina.',
  applicationName: SITE_NAME,
  openGraph: {
    type: 'website',
    siteName: SITE_NAME,
    locale: SITE_LOCALE,
    images: [{ url: DEFAULT_OG_IMAGE, width: 1200, height: 630, alt: SITE_NAME }],
  },
  twitter: { card: 'summary_large_image', images: [DEFAULT_OG_IMAGE] },
  formatDetection: { telephone: false, email: false, address: false },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: SITE_NAME,
  },
  // <meta name="mobile-web-app-capable"> moderno: Chrome marca el apple-* como
  // deprecado y pide este. iOS sigue usando appleWebApp (arriba).
  other: { 'mobile-web-app-capable': 'yes' },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  viewportFit: 'cover',
  themeColor: '#059669',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es-AR" suppressHydrationWarning className={`${inter.variable} ${archivo.variable}`}>
      <body className="font-sans antialiased">
        {/* Navidad 2026: decide en el navegador, antes de pintar el resto, si va la decoración
            (`data-season` en <html>). Ver `src/shared/season/navidad.ts`. Primero del <body> y no
            en <head>: React no hidrata el <head> y volvía a crear el script en el cliente, con su
            advertencia. Acá se hidrata como el script de `next-themes`. */}
        <script dangerouslySetInnerHTML={{ __html: NAVIDAD_BOOT_SCRIPT }} />
        {/* Degradés del gorro y las luces de Navidad, una vez por documento. */}
        <SeasonDefs />
        <SeasonGate />
        <ThemeProvider>
          <NextTopLoader color="#059669" showSpinner={false} />
          <a
            href="#main-content"
            className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-100 focus:bg-primary focus:text-primary-foreground focus:px-4 focus:py-2 focus:rounded-md focus:shadow-lg focus:outline-hidden focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2"
          >
            Saltar al contenido
          </a>
          {children}
          <Toaster />
          <WebVitalsReporter />
          <SiteAnalytics />
        </ThemeProvider>
      </body>
    </html>
  )
}
