'use client'

import { useRef, useState } from 'react'
import { track } from '@vercel/analytics'
import { Input } from '@/components/ui/input'
import { formatArs } from '@/lib/format'
import './precios.css'

export default function CalculadoraClavo() {
  const [price, setPrice] = useState('30000')
  const [missed, setMissed] = useState('2')
  const tracked = useRef(false)
  const total = Number(price) * Number(missed) * 4 * 100

  function markUsed(campo: 'turno' | 'ausentes') {
    if (tracked.current) return
    tracked.current = true
    track('calculadora_usada', { campo })
  }

  return (
    <fieldset className="pr-loss">
      <legend>¿Cuánto representan los turnos perdidos?</legend>
      <div>
        <label>
          Precio del turno ($)
          <Input
            type="text"
            inputMode="numeric"
            maxLength={7}
            value={price}
            onChange={(e) => {
              markUsed('turno')
              setPrice(e.target.value.replace(/\D/g, ''))
            }}
          />
        </label>
        <label>
          Turnos perdidos por semana
          <Input
            type="text"
            inputMode="numeric"
            maxLength={3}
            value={missed}
            onChange={(e) => {
              markUsed('ausentes')
              setMissed(e.target.value.replace(/\D/g, ''))
            }}
          />
        </label>
      </div>
      <output aria-live="polite">
        {price && missed
          ? `${formatArs(total)} en 4 semanas, sin descontar señas.`
          : 'Completá los dos campos para ver la estimación.'}
      </output>
    </fieldset>
  )
}
