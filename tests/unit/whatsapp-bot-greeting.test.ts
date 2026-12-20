import { describe, expect, it } from 'vitest'
import { isBareGreeting } from '@/modules/whatsapp-bot/whatsapp-bot.greeting'

describe('isBareGreeting', () => {
  it.each([
    'Hola',
    'hola!!',
    'Holaa',
    'Buenas',
    'Buenas tardes',
    'Buen día, cómo andás?',
    'Hola Zurdo',
    'hola carlos, todo bien?',
    'Qué tal',
    '👋 Hola',
  ])('"%s" es solo un saludo', (text) => {
    expect(isBareGreeting(text)).toBe(true)
  })

  it.each([
    'Hola, ¿hay turno?',
    'hola tenés de 5?',
    'Buenas, para hoy a las 21',
    'Tenés cancha?',
    'mañana a la noche',
    'Hola, quería saber si tienen lugar el jueves',
    'hola, hay?',
    'Buenas, cancha?',
    'hola mañana?',
    'buenas, turno',
    '',
  ])('"%s" ya trae un pedido (o no es saludo)', (text) => {
    expect(isBareGreeting(text)).toBe(false)
  })

  it('sin texto (audio o imagen) no es saludo', () => {
    expect(isBareGreeting(null)).toBe(false)
  })
})
