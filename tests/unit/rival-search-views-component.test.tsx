// @vitest-environment happy-dom
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { SearchView } from '@/app/(player)/rival/aviso/[id]/SearchView'
import {
  MatchSearchPanel,
  type MatchSearchData,
} from '@/app/(player)/rival/search/MatchSearchPanel'
import type { SearchPublic } from '@/modules/rival/search.types'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))

const NOW = new Date('2026-12-20T15:00:00Z')

const search: SearchPublic = {
  rival: false,
  needPlayers: 1,
  needGoalkeeper: true,
  tenantName: 'Complejo de prueba',
  courtName: null,
  startsAt: new Date('2026-12-21T22:00:00Z'),
  format: 5,
  maxStarters: 12,
  startersCount: 2,
  isOpen: true,
  club: null,
  myStatus: null,
  myRole: null,
  canManage: false,
  amIn: false,
  canChallenge: false,
  code: null,
}

const action = vi.fn(async () => ({ success: true as const }))

function view(over: Partial<SearchPublic>, whatsappHref: string | null = null) {
  return render(
    <SearchView
      id="11111111-1111-4111-8111-111111111111"
      search={{ ...search, ...over }}
      signedIn
      now={NOW}
      whatsappHref={whatsappHref}
      nickname="Nico"
      gates={null}
      actions={{
        applyAction: action,
        acceptCardAndApplyAction: action,
        withdrawAction: action,
        reportAction: action,
      }}
    />,
  )
}

describe('el aviso según quién lo mira', () => {
  it('abierto: los dos puestos en dock y denuncia en menú de opciones (sin competir con el dock)', () => {
    view({})
    expect(screen.getByRole('heading', { name: 'Faltan 1 jugador y 1 arquero' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Ir de jugador' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Ir de arquero' })).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Denunciar aviso' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Más opciones' }))
    expect(screen.getByRole('button', { name: 'Denunciar aviso' })).toBeVisible()
  })

  it('cerrado: dice lo mismo al descartado y ofrece otros', () => {
    view({ myStatus: 'rejected' })
    expect(screen.getByRole('heading', { name: 'Ese lugar ya no está' })).toBeVisible()
    expect(screen.getByRole('link', { name: 'Ver otros avisos' })).toBeVisible()
  })

  it('aceptado: con número escribe; sin número, el WhatsApp ya no se ve', () => {
    const accepted = { myStatus: 'accepted' as const, amIn: true, code: 'ABCDEFGH2345' }
    const { unmount } = view(accepted, 'https://wa.me/5491100000000')
    expect(screen.getByRole('heading', { name: 'Estás adentro' })).toBeVisible()
    expect(screen.getByRole('link', { name: 'Escribirle por WhatsApp' })).toBeVisible()
    unmount()
    const before = view(accepted)
    // Antes de la hora el partido sigue (un bloqueo también deja sin número).
    expect(screen.getByRole('heading', { name: 'El WhatsApp ya no se ve' })).toBeVisible()
    expect(screen.queryByRole('link', { name: 'Escribirle por WhatsApp' })).toBeNull()
    before.unmount()
    view({ ...accepted, startsAt: new Date('2000-01-01T22:00:00Z') })
    expect(screen.getByRole('heading', { name: 'Este aviso ya cerró' })).toBeVisible()
    expect(screen.queryByRole('link', { name: 'Escribirle por WhatsApp' })).toBeNull()
  })

  it('esperando respuesta: puede retirarse', () => {
    view({ myStatus: 'pending' })
    expect(screen.getByRole('button', { name: 'Retirar mi postulación' })).toBeVisible()
  })
})

const data: MatchSearchData = {
  code: 'ABCDEFGH2345',
  tenantName: 'Complejo de prueba',
  startsAt: search.startsAt,
  format: 5,
  freeSlots: 3,
  goalkeepers: 0,
  club: false,
  canPublish: true,
  search: null,
  applicants: [],
  defaultPhone: '',
  avisoBase: 'https://ejemplo.test/rival/aviso/',
}

const panel = (over: Partial<MatchSearchData> = {}) =>
  render(
    <MatchSearchPanel
      data={{ ...data, ...over }}
      publishAction={vi.fn()}
      closeAction={action}
      decideAction={action}
    />,
  )

describe('"Se busca" en La cancha', () => {
  it('la hoja de publicar no deja pasarse de los lugares libres', () => {
    panel()
    fireEvent.click(screen.getByRole('button', { name: 'Buscar gente' }))
    const more = screen.getByRole('button', { name: 'Un jugador más' })
    fireEvent.click(more)
    // 3 libres, uno para el arquero: hasta 2 jugadores.
    expect(more).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Buscamos arquero' }))
    expect(more).toBeEnabled()
  })

  it('publicado: resumen, postulados y las dos acciones', () => {
    panel({
      search: {
        id: '22222222-2222-4222-8222-222222222222',
        rival: false,
        needPlayers: 2,
        needGoalkeeper: false,
        isOpen: true,
        hidden: false,
        pending: 2,
      },
    })
    expect(screen.getByText('Buscan 2 jugadores')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Ver 2 postulados' })).toBeVisible()
    expect(screen.getByRole('link', { name: 'Pasar aviso' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Dejar de buscar' })).toBeEnabled()
  })

  const abierto = {
    id: '22222222-2222-4222-8222-222222222222',
    rival: false,
    needPlayers: 2,
    needGoalkeeper: false,
    isOpen: true,
    hidden: false,
    pending: 1,
  }
  const rulo = {
    applicationId: '33333333-3333-4333-8333-333333333333',
    nickname: 'Rulo',
    avatarUrl: null,
    role: 'field' as const,
    played: 0,
    club: null,
  }

  it('"Dejar de buscar" avisa que hay gente esperando y recién cierra al confirmar', async () => {
    action.mockClear()
    panel({ search: abierto })
    fireEvent.click(screen.getByRole('button', { name: 'Dejar de buscar' }))
    expect(screen.getByText(/Hay 1 persona esperando/)).toBeInTheDocument()
    expect(action).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Sí, dejar de buscar' }))
    await waitFor(() => expect(action).toHaveBeenCalledWith(data.code, abierto.id))
  })

  it('"Descartar" pide confirmar', async () => {
    action.mockClear()
    panel({ search: abierto, applicants: [rulo] })
    fireEvent.click(screen.getByRole('button', { name: 'Ver 1 postulado' }))
    fireEvent.click(screen.getByRole('button', { name: 'Descartar a Rulo' }))
    expect(action).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Sí, descartar' }))
    await waitFor(() =>
      expect(action).toHaveBeenCalledWith(data.code, abierto.id, rulo.applicationId, false),
    )
  })

  it('con el aviso cerrado no ofrece aceptar', () => {
    panel({ search: { ...abierto, isOpen: false }, applicants: [rulo], freeSlots: 0 })
    expect(screen.getByText('Listo, ya están todos')).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Ver 1 postulado' }))
    expect(screen.queryByRole('button', { name: 'Aceptar a Rulo' })).toBeNull()
  })
})
