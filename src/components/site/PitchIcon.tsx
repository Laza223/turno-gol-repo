/** La cancha de la pestaña Canchas (no está en Phosphor). */
export function PitchIcon({ 'aria-hidden': hidden }: { 'aria-hidden'?: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinejoin="round"
      aria-hidden={hidden}
      focusable="false"
    >
      <rect x="2.9" y="4.9" width="18.2" height="14.2" rx="1.6" />
      <path d="M12 5v14" />
      <circle cx="12" cy="12" r="2.6" />
    </svg>
  )
}
