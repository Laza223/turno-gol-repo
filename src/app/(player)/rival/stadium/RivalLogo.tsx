/** El logo de RIVAL (con "powered by TurnoGol") para las cabeceras de las pantallas completas. */
export function RivalLogo() {
  return (
    // SVG estático de public/: next/image no optimiza SVG y acá no hace falta.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/brand-assets/rival/rival-logo.svg"
      alt="RIVAL, powered by TurnoGol"
      className="rs-logo"
      width={155}
      height={31}
    />
  )
}
