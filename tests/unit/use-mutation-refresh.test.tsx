// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import { renderHook } from '@testing-library/react'
import { MutationRefreshProvider, useMutationRefresh } from '@/hooks/use-mutation-refresh'

const router = vi.hoisted(() => ({ refresh: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => router }))

describe('useMutationRefresh', () => {
  it('sin provider es router.refresh', () => {
    const { result } = renderHook(() => useMutationRefresh())
    result.current()
    expect(router.refresh).toHaveBeenCalledTimes(1)
  })

  it('con provider llama al refresco inyectado y no al router', () => {
    router.refresh.mockClear()
    const refresh = vi.fn()
    const wrapper = ({ children }: { children: ReactNode }) => (
      <MutationRefreshProvider refresh={refresh}>{children}</MutationRefreshProvider>
    )
    const { result } = renderHook(() => useMutationRefresh(), { wrapper })
    result.current()
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(router.refresh).not.toHaveBeenCalled()
  })
})
