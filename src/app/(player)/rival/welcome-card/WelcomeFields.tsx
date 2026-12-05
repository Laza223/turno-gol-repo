import type { ReactNode } from 'react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { SelectMenu } from '@/components/ui/select-menu'
import LocalityPicker from '@/components/geo/LocalityPicker'
import { PlayerPhotoField } from '@/components/rival/PlayerPhotoField'
import { GLASS_INPUT } from '@/components/world/portal-auth-styles'
import { cn } from '@/lib/utils'
import type { GeoLocality } from '@/modules/geo/geo.types'
import { RIVAL_PICK, RIVAL_PICK_MENU } from '../rival-classes'
import { initials } from '@/lib/format'
import {
  FIELD_ERROR,
  FIELD_IDS,
  POSITION_OPTIONS,
  type WelcomeFieldErrors,
  type WelcomeNeeds,
  type WelcomePhoto,
} from './welcome-copy'

/** Un grupo de campos con título propio (solo cuando la tarjeta pide los dos). */
function FieldGroup({ id, title, children }: { id: string; title?: string; children: ReactNode }) {
  return (
    <div
      role={title ? 'group' : undefined}
      aria-labelledby={title ? id : undefined}
      className="space-y-3"
    >
      {title && (
        <h3 id={id} className="text-lg font-semibold leading-6 text-portal-ink">
          {title}
        </h3>
      )}
      {children}
    </div>
  )
}

function NameField({
  field,
  label,
  value,
  onChange,
  help,
  fe,
}: {
  field: 'firstName' | 'lastName'
  label: string
  value: string
  onChange: (value: string) => void
  help?: string
  fe: WelcomeFieldErrors
}) {
  const id = FIELD_IDS[field]
  const message = fe.message(field)
  const describedBy = [help && `${id}-ayuda`, message && `${id}-error`].filter(Boolean).join(' ')
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-sm font-semibold text-portal-ink">
        {label}
      </Label>
      <Input
        id={id}
        name={field}
        autoComplete={field === 'firstName' ? 'given-name' : 'family-name'}
        autoCapitalize="words"
        maxLength={40}
        required
        value={value}
        onChange={(e) => {
          onChange(e.target.value)
          fe.clear(field)
        }}
        className={cn(
          GLASS_INPUT,
          'aria-invalid:border-portal-bad aria-invalid:focus-visible:outline-portal-bad',
        )}
        aria-invalid={message ? true : undefined}
        aria-describedby={describedBy || undefined}
      />
      {help && (
        <p id={`${id}-ayuda`} className="rv-small">
          {help}
        </p>
      )}
      {message && (
        <p {...fe.messageProps(field)} className={FIELD_ERROR}>
          {message}
        </p>
      )}
    </div>
  )
}

/**
 * Nombre y foto opcional. Sin apellido (`needs.name`) se piden los dos; con apellido, el nombre solo
 * va con las reglas (`identity`). La foto es parte de `identity`.
 */
export function IdentityFields({
  needs,
  name,
  onNameChange,
  lastName,
  onLastNameChange,
  photo,
  fe,
}: {
  needs: WelcomeNeeds
  name: string
  onNameChange: (value: string) => void
  lastName: string
  onLastNameChange: (value: string) => void
  photo?: WelcomePhoto
  fe: WelcomeFieldErrors
}) {
  return (
    <FieldGroup id="rival-grupo-vos">
      {(needs.identity || needs.name) && (
        <NameField
          field="firstName"
          label={needs.name ? 'Nombre o apodo' : 'Tu nombre'}
          value={name}
          onChange={onNameChange}
          help={needs.name ? undefined : 'Los demás ven solo tu nombre y la inicial del apellido.'}
          fe={fe}
        />
      )}
      {needs.name && (
        <NameField
          field="lastName"
          label="Apellido"
          value={lastName}
          onChange={onLastNameChange}
          help="Los demás ven solo tu nombre o apodo y la inicial del apellido."
          fe={fe}
        />
      )}
      {needs.identity && photo && (
        <PlayerPhotoField
          compact
          url={photo.url}
          initials={initials(name, lastName)}
          uploadAction={photo.uploadAction}
          removeAction={photo.removeAction}
        />
      )}
    </FieldGroup>
  )
}

/** Lo que se guarda: "Luján, Buenos Aires". */
const formatZone = (l: GeoLocality) => `${l.city}, ${l.province}`

/**
 * Inversa de `formatZone`. Un valor viejo sin provincia ("Jáuregui", "Otra zona") da `null`: el
 * campo vuelve a pedirse en vez de reenviar algo que el servidor ya no acepta.
 */
function parseZone(zone: string): GeoLocality | null {
  const i = zone.lastIndexOf(', ')
  if (i <= 0) return null
  return {
    city: zone.slice(0, i),
    province: zone.slice(i + 2),
    lat: null,
    lng: null,
    source: 'dataset',
  }
}

/** Posición (si corresponde) y zona (lo de `profile`). */
export function ProfileFields({
  needs,
  grouped,
  position,
  onPositionChange,
  zone,
  onZoneChange,
  fe,
}: {
  needs: WelcomeNeeds
  grouped: boolean
  position: string
  onPositionChange: (value: string) => void
  zone: string
  onZoneChange: (value: string) => void
  fe: WelcomeFieldErrors
}) {
  const zoneMessage = fe.message('zone')
  return (
    <FieldGroup id="rival-grupo-organizador" title={grouped ? 'Para el organizador' : undefined}>
      {needs.position && (
        <div className="space-y-1.5">
          <Label htmlFor="rival-posicion-select" className="text-sm font-semibold text-portal-ink">
            Tu posición
          </Label>
          <SelectMenu
            id="rival-posicion-select"
            name="position"
            value={position}
            onChange={onPositionChange}
            options={POSITION_OPTIONS}
            placeholder="Elegí tu posición"
            className={RIVAL_PICK}
            contentClassName={RIVAL_PICK_MENU}
          />
        </div>
      )}

      <div className="space-y-1.5">
        <Label htmlFor="rival-zona" className="text-sm font-semibold text-portal-ink">
          Tu zona
        </Label>
        <input type="hidden" name="zone" value={zone} />
        <LocalityPicker
          id="rival-zona"
          value={parseZone(zone)}
          onChange={(l) => {
            onZoneChange(l ? formatZone(l) : '')
            fe.clear('zone')
          }}
          placeholder="Escribí tu zona"
          locateStyle="icon"
          inputClassName={RIVAL_PICK}
          listClassName={RIVAL_PICK_MENU}
          aria-invalid={zoneMessage ? true : undefined}
          aria-describedby={zoneMessage ? 'rival-zona-error' : undefined}
        />
        {zoneMessage && (
          <p {...fe.messageProps('zone')} className={FIELD_ERROR}>
            {zoneMessage}
          </p>
        )}
      </div>
    </FieldGroup>
  )
}
