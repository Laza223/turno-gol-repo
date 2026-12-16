import type { ReactNode } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { DownloadSimpleIcon, ShareNetworkIcon } from '@phosphor-icons/react/ssr'
import { WhatsappIcon } from '@/components/icons/WhatsappIcon'
import { buttonVariants } from '@/components/ui/button'
import { Logo } from '@/components/ui/logo'
import { cn } from '@/lib/utils'
import { BrandLogo } from './BrandLogo'
import { BRANDS } from './brands'

type Brand = keyof typeof BRANDS | 'turnogol'

function PageLogo({ brand }: { brand: Brand }) {
  if (brand !== 'turnogol') return <BrandLogo brand={brand} className="lz-logo" decorative />
  return <Logo textClassName="text-white" accentClassName="text-emerald-400" />
}

const homeLabel = (brand: Brand) =>
  brand === 'turnogol' ? 'TurnoGol, inicio' : `${BRANDS[brand].name}, ir al inicio de TurnoGol`

export function LaunchHeader({ brand }: { brand: Brand }) {
  return (
    <header className="lz-top glass">
      <Link href="/" aria-label={homeLabel(brand)} className="lz-home">
        <PageLogo brand={brand} />
      </Link>
      <span>Próximamente</span>
    </header>
  )
}

export function LaunchFooter({
  brand,
  links,
}: {
  brand: Brand
  links: ReadonlyArray<{ href: string; label: string }>
}) {
  return (
    <footer className="lz-foot">
      <div className="lz-w">
        <Link href="/" aria-label={homeLabel(brand)} className="lz-home">
          <PageLogo brand={brand} />
        </Link>
        <nav aria-label="Más de TurnoGol">
          {links.map(({ href, label }) => (
            <Link key={href} href={href}>
              {label}
            </Link>
          ))}
        </nav>
      </div>
    </footer>
  )
}

/** El único botón de cada página. Siempre un link armado en el servidor, nunca `window.open`. */
export function WhatsappCta({
  href,
  children,
  note,
}: {
  href: string
  children: ReactNode
  note?: string
}) {
  return (
    <div className="lz-cta">
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className={cn(buttonVariants({ variant: 'pill', size: 'pill' }), 'lz-go')}
      >
        <WhatsappIcon aria-hidden />
        {children}
      </a>
      {note ? (
        <p className="lz-note">
          <b>Próximamente.</b> {note}
        </p>
      ) : null}
    </div>
  )
}

/** El partido en el celular, dibujado: muestra cómo se ve, no se toca. */
export function PhoneExample({ cutting = false }: { cutting?: boolean }) {
  return (
    <div className="lz-ph" aria-hidden>
      <div className="lz-scr">
        <Image src="/cam/jugada.webp" alt="" fill sizes="(width < 900px) 92vw, 780px" />
        <div className="lz-scr__ui">
          <span className="lz-rec" data-on={cutting ? '' : undefined} />
          <div className="lz-bar">
            {cutting ? '14:18' : '14:06'}
            <span className="lz-track">{cutting ? <i /> : null}</span>
            60:00
          </div>
        </div>
      </div>
    </div>
  )
}

/** La jugada cortada, con la marca. También es un dibujo. */
export function ClipExample() {
  return (
    <div className="lz-card glass" aria-hidden>
      <div className="lz-clip">
        <Image src="/cam/jugada-vertical.webp" alt="" fill sizes="300px" />
        <BrandLogo brand="replay" className="lz-mark" decorative />
      </div>
      <div className="lz-act">
        <span>
          <ShareNetworkIcon weight="fill" />
          Compartir
        </span>
        <span>
          <DownloadSimpleIcon weight="bold" />
        </span>
      </div>
    </div>
  )
}

/** Lista de puntos: un título corto y una línea que lo explica. */
export function PointList({
  className,
  points,
}: {
  className: string
  points: ReadonlyArray<{ title: string; text: string }>
}) {
  return (
    <ul className={className}>
      {points.map(({ title, text }) => (
        <li key={title}>
          <h3>{title}</h3>
          <p>{text}</p>
        </li>
      ))}
    </ul>
  )
}
