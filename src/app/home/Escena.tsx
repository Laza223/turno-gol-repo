/**
 * Las escenas dibujadas de la home (el complejo visto desde arriba). Son dos recortes distintos
 * por tamaño de pantalla, no la misma foto más chica: en el celular se ve una franja y en la
 * compu el complejo entero, así que van con `<picture>` y no con `next/image`, que no hace
 * dirección de arte. Ya salen en WebP del render, con el tamaño exacto en el que se muestran.
 *
 * El recorte de cada archivo coincide con la relación del hueco donde entra (`home.css`), así que
 * la imagen no se recorta de nuevo y las marcas en SVG caen justo sobre la cancha.
 */
export function Foto({
  base,
  width,
  height,
  className,
}: {
  /** Nombre del archivo sin el sufijo de ancho, dentro de `public/home/`. */
  base: string
  /** Tamaño del archivo del celular, para que el navegador reserve el lugar. */
  width: number
  height: number
  className?: string
}) {
  return (
    <picture className={className}>
      <source
        media="(min-width: 64rem)"
        srcSet={`/home/${base}-1440.webp`}
        width={1440}
        height={900}
      />
      {/* eslint-disable-next-line @next/next/no-img-element -- dibujo decorativo con dos recortes; next/image no hace dirección de arte */}
      <img
        src={`/home/${base}-390.webp`}
        alt=""
        width={width}
        height={height}
        loading="lazy"
        decoding="async"
      />
    </picture>
  )
}
