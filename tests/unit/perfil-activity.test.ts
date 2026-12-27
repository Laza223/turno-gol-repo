import { describe, expect, it } from 'vitest'
import { mergePlayerActivity } from '@/modules/players/activity.service'

describe('mergePlayerActivity — contador único deduplicado de /perfil', () => {
  it('muestra el historial real a un jugador que nunca reservó la cancha pero jugó en RIVAL', () => {
    expect(
      mergePlayerActivity({
        bookingsPlayed: 0,
        bookingsVenues: 0,
        bookingsStreakWeeks: 0,
        rivalPlayed: 4,
        rivalVenues: 2,
        rivalStreakWeeks: 3,
        overlappingBookingCount: 0,
      }),
    ).toEqual({ played: 4, venues: 2, streakWeeks: 3 })
  })

  it('deduplica cuando las reservas completadas ya tienen partido RIVAL vinculado (cero doble conteo)', () => {
    expect(
      mergePlayerActivity({
        bookingsPlayed: 5,
        bookingsVenues: 2,
        bookingsStreakWeeks: 2,
        rivalPlayed: 3,
        rivalVenues: 2,
        rivalStreakWeeks: 2,
        overlappingBookingCount: 3,
      }),
    ).toEqual({ played: 5, venues: 2, streakWeeks: 2 })
  })

  it('suma las reservas propias más los partidos RIVAL jugados en turnos de otros sin duplicar', () => {
    expect(
      mergePlayerActivity({
        bookingsPlayed: 5,
        bookingsVenues: 2,
        bookingsStreakWeeks: 1,
        rivalPlayed: 7,
        rivalVenues: 3,
        rivalStreakWeeks: 4,
        overlappingBookingCount: 3,
      }),
    ).toEqual({ played: 9, venues: 3, streakWeeks: 4 })
  })
})
