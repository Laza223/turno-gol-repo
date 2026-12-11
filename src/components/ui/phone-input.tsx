'use client'

import React, { useEffect, useState, useRef, useId } from 'react'
import { CaretDownIcon, CheckIcon, MagnifyingGlassIcon } from '@phosphor-icons/react/ssr'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import { COUNTRIES, formatFullPhone, parsePhoneNumber, type CountryOption } from '@/lib/phone'
import { normalizeForSearch } from '@/lib/search'
import { FieldError } from '@/components/ui/field-error'

export interface PhoneInputProps {
  id?: string
  name?: string
  label?: string
  defaultValue?: string
  value?: string
  onChange?: (fullValue: string) => void
  error?: string
  helper?: string
  required?: boolean
  disabled?: boolean
  placeholder?: string
  className?: string
  inputClassName?: string
  autoComplete?: string
  /** Error dibujado por el consumidor: marca el input y lo asocia al mensaje. */
  'aria-invalid'?: boolean
  'aria-describedby'?: string
}

export function PhoneInput({
  id: explicitId,
  name = 'phone',
  label,
  defaultValue = '',
  value: controlledValue,
  onChange,
  error,
  helper,
  required = false,
  disabled = false,
  placeholder = '11 1234-5678',
  className,
  inputClassName,
  autoComplete = 'tel-national',
  'aria-invalid': ariaInvalid,
  'aria-describedby': ariaDescribedBy,
}: PhoneInputProps) {
  const generatedId = useId()
  const inputId = explicitId || `phone-input-${generatedId}`

  // Initial value parsing
  const initial = parsePhoneNumber(controlledValue ?? defaultValue)
  const [country, setCountry] = useState<CountryOption>(initial.country)
  const [nationalNumber, setNationalNumber] = useState<string>(initial.nationalNumber)
  const [isOpen, setIsOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  // Opción resaltada con el teclado (flechas + Enter): el foco se queda en el buscador.
  const [activeIndex, setActiveIndex] = useState(0)

  const searchInputRef = useRef<HTMLInputElement>(null)
  const numberInputRef = useRef<HTMLInputElement>(null)

  // Sincroniza el estado interno cuando el `value` controlado cambia desde
  // afuera. Va DURANTE el render comparando contra el valor anterior (el patrón
  // que documenta React para adaptar estado a un cambio de prop) y no en un
  // efecto: con el efecto, un value nuevo pintaba primero el teléfono viejo y
  // se corregía en un segundo render.
  const [lastControlledValue, setLastControlledValue] = useState(controlledValue)
  if (controlledValue !== undefined && controlledValue !== lastControlledValue) {
    const parsed = parsePhoneNumber(controlledValue)
    setLastControlledValue(controlledValue)
    setCountry(parsed.country)
    setNationalNumber(parsed.nationalNumber)
  }

  // El panel es un Radix Popover portaled: cierre por click-afuera y Esc los
  // maneja Radix (el listener manual de mousedown cerraría el panel al
  // clickear ADENTRO, porque el contenido ya no vive dentro del container).

  const fullValue = formatFullPhone(country, nationalNumber)
  const messageId = `${inputId}-message`
  const describedBy =
    [ariaDescribedBy, error || helper ? messageId : undefined].filter(Boolean).join(' ') ||
    undefined

  const handleCountrySelect = (c: CountryOption) => {
    setCountry(c)
    setIsOpen(false)
    const newFull = formatFullPhone(c, nationalNumber)
    onChange?.(newFull)
    numberInputRef.current?.focus()
  }

  const handleNumberChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    let val = e.target.value
    // If user pastes +54..., parse it intelligently
    if (val.startsWith('+')) {
      const parsed = parsePhoneNumber(val)
      setCountry(parsed.country)
      val = parsed.nationalNumber
    }
    setNationalNumber(val)
    const newFull = formatFullPhone(country, val)
    onChange?.(newFull)
  }

  // Sin acentos ni mayúsculas: "peru" encuentra Perú y "mexico", México.
  const query = normalizeForSearch(searchQuery)
  const filteredCountries = COUNTRIES.filter(
    (c) =>
      normalizeForSearch(c.name).includes(query) ||
      c.dialCode.includes(query) ||
      c.code.toLowerCase().includes(query),
  )
  const activeCountry = filteredCountries[Math.min(activeIndex, filteredCountries.length - 1)]

  // Con las flechas, la opción resaltada se mantiene a la vista dentro de la lista con scroll.
  const activeCode = activeCountry?.code
  useEffect(() => {
    if (!isOpen || !activeCode) return
    document
      .getElementById(`${inputId}-country-${activeCode}`)
      ?.scrollIntoView?.({ block: 'nearest' })
  }, [isOpen, activeCode, inputId])

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (filteredCountries.length === 0) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActiveIndex((i) => (i + 1) % filteredCountries.length)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActiveIndex((i) => (i <= 0 ? filteredCountries.length - 1 : i - 1))
    } else if (e.key === 'Enter') {
      // Enter nunca envía el formulario que contiene el popover: elige el país resaltado.
      e.preventDefault()
      if (activeCountry) handleCountrySelect(activeCountry)
    }
  }

  return (
    <div className={cn('space-y-1.5', className)}>
      {label && (
        <label htmlFor={inputId} className="block text-sm font-medium text-foreground">
          {label} {required && <span className="text-red-500 dark:text-red-400">*</span>}
        </label>
      )}

      {/* Hidden input to ensure standard HTML forms / Server Actions receive full international string */}
      {name && <input type="hidden" name={name} value={fullValue} />}

      <Popover
        open={isOpen}
        onOpenChange={(open) => {
          setIsOpen(open)
          if (open) {
            setSearchQuery('')
            setActiveIndex(0)
          }
        }}
      >
        <div className="relative flex rounded-lg shadow-xs">
          {/* Country Selector Button */}
          <PopoverTrigger asChild>
            <button
              type="button"
              disabled={disabled}
              className={cn(
                'flex items-center gap-1.5 rounded-l-lg border border-r-0 border-input bg-muted/40 px-3 text-sm font-medium text-foreground transition-colors hover:bg-muted/80 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:z-10 disabled:cursor-not-allowed disabled:opacity-50 h-11 md:h-10 select-none',
                error && 'border-red-500 dark:border-red-400',
              )}
            >
              <span className="text-base leading-none" role="img" aria-label={country.name}>
                {country.flag}
              </span>
              <span className="font-semibold text-xs text-muted-foreground">
                {country.dialCode}
              </span>
              <span className="sr-only">Seleccionar código de país. Actual: {country.name}</span>
              <CaretDownIcon
                className="h-3.5 w-3.5 text-muted-foreground transition-transform duration-200"
                style={{ transform: isOpen ? 'rotate(180deg)' : undefined }}
              />
            </button>
          </PopoverTrigger>

          {/* National Number Input */}
          <input
            ref={numberInputRef}
            id={inputId}
            type="tel"
            inputMode="tel"
            autoComplete={autoComplete}
            disabled={disabled}
            placeholder={placeholder}
            aria-invalid={ariaInvalid ?? (error ? true : undefined)}
            aria-describedby={describedBy}
            value={nationalNumber}
            onChange={handleNumberChange}
            className={cn(
              // text-base en mobile: < 16px dispara el zoom de iOS al enfocar.
              'flex h-11 md:h-10 w-full rounded-r-lg border border-input bg-card px-3.5 py-2 text-base md:text-sm text-foreground ring-offset-background transition-colors placeholder:text-muted-foreground hover:border-muted-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:border-primary focus-visible:z-10 disabled:cursor-not-allowed disabled:opacity-50',
              error &&
                'border-red-500 dark:border-red-400 focus-visible:ring-red-500 dark:focus-visible:ring-red-400',
              inputClassName,
            )}
          />

          {/* Country Picker: Popover portaled (Radix) — no se clipea dentro de
            modales con overflow (ej. BookingFormModal). */}
          <PopoverContent
            align="start"
            sideOffset={6}
            className="w-72 overflow-hidden p-0"
            // Radix rinde el Content con role="dialog": sin nombre accesible, axe lo
            // marca (aria-dialog-name) y el lector de pantalla solo anuncia "diálogo".
            aria-label="Elegir país"
            // El foco inicial va al buscador, no al primer item.
            onOpenAutoFocus={(e) => {
              e.preventDefault()
              searchInputRef.current?.focus()
            }}
            // Al elegir país devolvemos el foco al input del número a mano.
            onCloseAutoFocus={(e) => e.preventDefault()}
          >
            <div className="p-2 border-b border-border bg-muted/20">
              <div className="relative">
                <MagnifyingGlassIcon className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                <input
                  ref={searchInputRef}
                  type="text"
                  role="combobox"
                  aria-expanded
                  aria-controls={`${inputId}-countries`}
                  aria-autocomplete="list"
                  aria-activedescendant={
                    activeCountry ? `${inputId}-country-${activeCountry.code}` : undefined
                  }
                  autoComplete="off"
                  spellCheck={false}
                  aria-label="Buscar país o código"
                  placeholder="Buscar país o código..."
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value)
                    setActiveIndex(0)
                  }}
                  onKeyDown={handleSearchKeyDown}
                  // text-base en mobile: este buscador estaba en text-xs (12px) —
                  // el zoom de iOS acá era el más agresivo, y encima dentro de un popover.
                  className="h-11 md:h-9 w-full rounded-md border border-input bg-background pl-8 pr-3 text-base md:text-xs text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-hidden focus:ring-1 focus:ring-ring"
                />
              </div>
            </div>

            {/* El "no hay resultados" va FUERA del listbox: un role="listbox" solo
                admite hijos `option`/`group` (aria-required-children). */}
            {filteredCountries.length === 0 && (
              <p className="px-3 py-4 text-center text-xs text-muted-foreground">
                No se encontraron países
              </p>
            )}
            {/* tabIndex={0}: la lista scrollea, así que tiene que ser alcanzable por
                teclado o el contenido de abajo es inaccesible sin mouse
                (scrollable-region-focusable). aria-label: sin él, un listbox no
                tiene nombre accesible (aria-input-field-name). */}
            <ul
              id={`${inputId}-countries`}
              role="listbox"
              aria-label="Países"
              tabIndex={0}
              className="max-h-56 overflow-y-auto p-1 scrollbar-thin focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
            >
              {filteredCountries.map((c) => {
                const isSelected = c.code === country.code
                const isActive = c.code === activeCountry?.code
                return (
                  <li
                    key={c.code}
                    id={`${inputId}-country-${c.code}`}
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => handleCountrySelect(c)}
                    className={cn(
                      // 44 px de alto en el teléfono; el texto de 12 px queda para la compu.
                      'flex min-h-11 items-center justify-between rounded-lg px-2.5 py-2 text-sm md:min-h-0 md:text-xs cursor-pointer transition-colors select-none',
                      isSelected
                        ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-semibold'
                        : 'text-foreground',
                      isActive && !isSelected && 'bg-muted/80',
                      !isActive && 'hover:bg-muted/80',
                    )}
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="text-base leading-none">{c.flag}</span>
                      <span>{c.name}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-muted-foreground font-normal">
                        {c.dialCode}
                      </span>
                      {isSelected && (
                        <CheckIcon className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                      )}
                    </div>
                  </li>
                )
              })}
            </ul>
          </PopoverContent>
        </div>
      </Popover>

      {/* red-600 sobre bg-background da 3.89:1 y viola AA (color-contrast);
          red-700 da 5.21:1. Mismo idiom que emerald-700/emerald-400. */}
      <FieldError id={messageId}>{error}</FieldError>
      {!error && helper && (
        <p id={messageId} className="text-xs text-muted-foreground">
          {helper}
        </p>
      )}
    </div>
  )
}
