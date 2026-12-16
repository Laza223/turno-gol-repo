import Image from 'next/image'
import { BRANDS } from './brands'

/**
 * El logo de cada página. `decorative` cuando el nombre ya está dicho al lado (la marca de agua de
 * una jugada de ejemplo). `unoptimized`: es un SVG propio, el optimizador de imágenes no lo acepta.
 */
export function BrandLogo({
  brand,
  className,
  decorative = false,
}: {
  brand: keyof typeof BRANDS
  className?: string
  decorative?: boolean
}) {
  const { src, name, width } = BRANDS[brand]
  return (
    <Image
      src={src}
      alt={decorative ? '' : name}
      width={width}
      height={1150}
      unoptimized
      className={className}
    />
  )
}
