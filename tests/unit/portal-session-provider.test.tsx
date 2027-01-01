// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, waitFor } from '@testing-library/react'
import {
  PortalSessionProvider,
  usePortalSession,
  type PortalSessionContextValue,
} from '@/components/site/PortalSessionProvider'

beforeEach(() => {
  vi.resetModules()
  vi.restoreAllMocks()
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('PortalSessionProvider', () => {
  it('deduplica fetches concurrentes de /api/player/session y preserva estabilidad referencial', async () => {
    let resolveFetch!: (res: Response) => void
    const fetchMock = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve
        }),
    )
    vi.stubGlobal('fetch', fetchMock)

    const seen: PortalSessionContextValue[] = []
    function Consumer() {
      const ctx = usePortalSession()
      seen.push(ctx)
      return <span data-testid="name">{ctx.session?.firstName ?? 'anon'}</span>
    }

    const { rerender } = render(
      <>
        <PortalSessionProvider>
          <Consumer />
        </PortalSessionProvider>
        <PortalSessionProvider>
          <Consumer />
        </PortalSessionProvider>
      </>,
    )

    expect(fetchMock).toHaveBeenCalledTimes(1)

    await act(async () => {
      resolveFetch(
        new Response(
          JSON.stringify({
            data: {
              session: null,
              favoriteTenantIds: [],
              staffPanelPath: null,
              rivalEnabled: false,
              rivalWelcomed: false,
              rivalV2: false,
              rivalClub: false,
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      await Promise.resolve()
    })

    // Como el payload coincide estructuralmente con ANON_SESSION, no dispara re-renders extra.
    const countAfterResolve = seen.length
    expect(countAfterResolve).toBe(2)

    rerender(
      <>
        <PortalSessionProvider>
          <Consumer />
        </PortalSessionProvider>
        <PortalSessionProvider>
          <Consumer />
        </PortalSessionProvider>
      </>,
    )
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('aborta el fetch tras timeout de 8s sin colgar el estado', async () => {
    vi.useFakeTimers()
    const mod = await import('@/components/site/PortalSessionProvider')
    let aborted = false
    const fetchMock = vi.fn((_url: string, init?: RequestInit) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          aborted = true
          reject(new DOMException('Aborted', 'AbortError'))
        })
      })
    })
    vi.stubGlobal('fetch', fetchMock)

    function Consumer() {
      const { session } = mod.usePortalSession()
      return <span>{session ? session.firstName : 'anon'}</span>
    }

    const { container } = render(
      <mod.PortalSessionProvider>
        <Consumer />
      </mod.PortalSessionProvider>,
    )

    await act(async () => {
      await vi.advanceTimersByTimeAsync(8_100)
    })

    expect(aborted).toBe(true)
    expect(container.textContent).toBe('anon')
  })

  it('si /api/player/session devuelve datos idénticos al seed previo no re-renderiza', async () => {
    const mod = await import('@/components/site/PortalSessionProvider')
    const fetchMock = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            data: {
              session: {
                playerId: 'p1',
                firstName: 'Ana',
                lastName: 'Pérez',
                avatarUrl: null,
                email: 'ana@example.com',
              },
              favoriteTenantIds: ['t1'],
              staffPanelPath: null,
              rivalEnabled: true,
              rivalWelcomed: true,
              rivalV2: false,
              rivalClub: false,
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    )
    vi.stubGlobal('fetch', fetchMock)

    const onRender = vi.fn()
    function Consumer({ notify }: { notify: () => void }) {
      notify()
      const { session, favoriteTenantIds } = mod.usePortalSession()
      return <span>{`${session?.firstName ?? 'anon'}:${favoriteTenantIds.size}`}</span>
    }

    const { container } = render(
      <mod.PortalSessionProvider>
        <Consumer notify={onRender} />
      </mod.PortalSessionProvider>,
    )

    await waitFor(() => expect(container.textContent).toBe('Ana:1'))
    const stableRenders = onRender.mock.calls.length

    // Remonta sin initialValue: el segundo fetch devuelve exactamente los mismos campos y Set.
    cleanup()
    onRender.mockClear()
    const view2 = render(
      <mod.PortalSessionProvider>
        <Consumer notify={onRender} />
      </mod.PortalSessionProvider>,
    )
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(view2.container.textContent).toBe('Ana:1')
    expect(onRender).toHaveBeenCalledTimes(1)
    expect(stableRenders).toBeGreaterThanOrEqual(1)
  })
})
