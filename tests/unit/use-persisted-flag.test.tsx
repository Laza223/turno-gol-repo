// @vitest-environment happy-dom
//
// `usePersistedFlag` / `usePersistedString` guardan en localStorage; debajo de
// `InMemoryPersistenceProvider` (la demo en memoria) no lo tocan.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { ReactNode } from 'react'
import { act, renderHook } from '@testing-library/react'
import {
  InMemoryPersistenceProvider,
  usePersistedFlag,
  usePersistedString,
} from '@/hooks/use-persisted-flag'
import { useDismissibleHint } from '@/hooks/use-dismissible-hint'

const KEY = 'tg:test-flag'
const FLAG = { on: '1', off: '0', serverValue: true } as const

const inMemory = ({ children }: { children: ReactNode }) => (
  <InMemoryPersistenceProvider>{children}</InMemoryPersistenceProvider>
)

beforeEach(() => localStorage.clear())
afterEach(() => localStorage.clear())

describe('usePersistedFlag — por defecto (localStorage)', () => {
  it('lee lo guardado y escribe en localStorage', () => {
    localStorage.setItem(KEY, '0')
    const { result } = renderHook(() => usePersistedFlag(KEY, FLAG))
    expect(result.current[0]).toBe(false)
    act(() => result.current[1](true))
    expect(result.current[0]).toBe(true)
    expect(localStorage.getItem(KEY)).toBe('1')
  })
})

describe('usePersistedFlag — InMemoryPersistenceProvider', () => {
  it('no lee lo que hay en localStorage ni escribe ahí: el cambio vive en memoria', () => {
    localStorage.setItem(KEY, '1')
    const { result } = renderHook(() => usePersistedFlag(KEY, FLAG), { wrapper: inMemory })
    // Arranca de cero aunque el disco diga '1'.
    expect(result.current[0]).toBe(false)
    act(() => result.current[1](true))
    expect(result.current[0]).toBe(true)
    act(() => result.current[1](false))
    expect(result.current[0]).toBe(false)
    expect(localStorage.getItem(KEY)).toBe('1')
    expect(localStorage.length).toBe(1)
  })

  it('al desmontar el provider se olvida todo', () => {
    const first = renderHook(() => usePersistedFlag(KEY, FLAG), { wrapper: inMemory })
    act(() => first.result.current[1](true))
    first.unmount()
    const second = renderHook(() => usePersistedFlag(KEY, FLAG), { wrapper: inMemory })
    expect(second.result.current[0]).toBe(false)
    expect(localStorage.length).toBe(0)
  })

  it('usePersistedString tampoco toca localStorage', () => {
    const { result } = renderHook(() => usePersistedString(KEY, null), { wrapper: inMemory })
    expect(result.current[0]).toBeNull()
    act(() => result.current[1]((prev) => `${prev ?? ''}x`))
    act(() => result.current[1]((prev) => `${prev ?? ''}y`))
    expect(result.current[0]).toBe('xy')
    expect(localStorage.length).toBe(0)
  })

  it('el aviso descartable de la grilla (useDismissibleHint) se descarta solo en memoria', () => {
    const { result } = renderHook(() => useDismissibleHint(KEY), { wrapper: inMemory })
    expect(result.current.dismissed).toBe(false)
    act(() => result.current.dismiss())
    expect(result.current.dismissed).toBe(true)
    expect(localStorage.length).toBe(0)
  })
})
