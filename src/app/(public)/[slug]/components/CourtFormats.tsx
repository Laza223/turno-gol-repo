'use client'
import { useContext } from 'react'
import { CaretRightIcon, NavigationArrowIcon } from '@phosphor-icons/react'
import { ProfileContext } from './ProfileLayout'
import type { PublicCourtCard } from '@/modules/tenants/public.service'

function Pitch({ size }: { size: number }) {
  const lines = size <= 7 ? 2 : 3
  return (
    <svg viewBox="0 0 72 42" width="70" aria-hidden="true" fill="none" stroke="currentColor">
      <g opacity=".4">
        <rect x="1" y="1" width="70" height="40" rx="5" />
        <path d="M36 1v40M1 14h8v14H1M71 14h-8v14h8" />
        <circle cx="36" cy="21" r="6" />
      </g>
      {[false, true].map((reverse) => (
        <g
          key={String(reverse)}
          transform={reverse ? 'translate(72) scale(-1 1)' : undefined}
          fill={reverse ? 'none' : 'currentColor'}
        >
          {Array.from({ length: size }, (_, i) => {
            const col = (i - 1) % lines
            const count = Math.ceil((size - 1 - col) / lines)
            return (
              <circle
                key={i}
                cx={i ? 14 + (col * 16) / (lines - 1) : 6}
                cy={i ? (42 * (Math.floor((i - 1) / lines) + 1)) / (count + 1) : 21}
                r="1.6"
              />
            )
          })}
        </g>
      ))}
    </svg>
  )
}
export default function CourtFormats({
  courts,
  directions,
}: {
  courts: Pick<PublicCourtCard, 'format' | 'name' | 'isCovered'>[]
  directions?: string | null
}) {
  const profile = useContext(ProfileContext)
  if (!profile || profile.expired) return null
  const formats = [...new Set(courts.map((c) => c.format))].sort((a, b) => a - b)
  const sameRoof = courts.every((c) => c.isCovered === courts[0]?.isCovered)
  return (
    <>
      {courts.length > 0 && (
        <section className="profile-formats">
          <h2 className="fr-h2">
            {courts.length === 1 ? 'La cancha' : `Las ${courts.length} canchas`}
          </h2>
          {sameRoof && courts.length > 1 && (
            <p>Todas son {courts[0]?.isCovered ? 'cubiertas' : 'descubiertas'}.</p>
          )}
          {formats.map((f) => (
            <button type="button" key={f} onClick={() => profile.book(f)}>
              <Pitch size={f} />
              <span>
                <b>Fútbol {f}</b>
                <small>
                  {new Intl.ListFormat('es-AR').format(
                    courts.filter((c) => c.format === f).map((c) => c.name),
                  )}
                </small>
              </span>
              <CaretRightIcon aria-hidden />
            </button>
          ))}
        </section>
      )}
      <div className="profile-actions">
        {directions && (
          <a href={directions} target="_blank" rel="noopener noreferrer">
            <NavigationArrowIcon aria-hidden /> Cómo llegar
          </a>
        )}
        <button type="button" onClick={() => profile.book()}>
          {profile.time ? 'Mi turno · ' + profile.time : 'Ver turnos'}
        </button>
      </div>
    </>
  )
}
