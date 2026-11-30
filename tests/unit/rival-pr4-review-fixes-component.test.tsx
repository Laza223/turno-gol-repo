// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { LeaveMatch } from '@/app/(player)/rival/p/[code]/LeaveMatch'
import { myStatusLine } from '@/app/(player)/rival/p/[code]/People'
import { OrganizerActions } from '@/app/(player)/rival/p/[code]/OrganizerActions'
import { PublishToBoard } from '@/app/(player)/rival/p/[code]/PublishToBoard'
import { ReportEntry } from '@/app/(player)/rival/p/[code]/ReportButton'
import { ParticipantMatchView } from '@/app/(player)/rival/partido/[id]/ParticipantMatchView'
import type { RivalMyMatch } from '@/modules/rival/rival.types'

afterEach(cleanup)

const ok = vi.fn(async () => ({ success: true as const }))
const NOT_EXISTS = 'El partido no existe'
// La marca del verde (variante `pill`); con espacios, para que `aria-pressed:from-…` de los chips no cuente.
const GREEN = /(^|\s)from-\(--portal-btn-a\)(\s|$)/

describe('LeaveMatch: el efecto se dice una vez', () => {
  it('no repite en la pantalla el texto del banco: vive en el diálogo', () => {
    render(<LeaveMatch matchId="m1" leaveAction={ok} />)
    expect(screen.getByRole('button', { name: 'Me bajo' })).toBeTruthy()
    expect(screen.queryByText(/alguien del banco ocupa tu lugar/)).toBeNull()
  })
})

describe('denunciar: una sola entrada al pie', () => {
  const ana = [{ playerId: 'p1', name: 'Ana P.' }]

  it('a una persona no ofrece "El partido no existe"; al partido sí', async () => {
    render(<ReportEntry matchId="m1" people={ana} reportMatchAction={ok} reportPlayerAction={ok} />)
    // Un solo botón para todo: la hoja pregunta qué se denuncia.
    fireEvent.click(screen.getByRole('button', { name: 'Denunciar' }))
    expect(await screen.findByText('¿Qué querés denunciar?')).toBeTruthy()
    fireEvent.click(screen.getByRole('radio', { name: 'Ana P.' }))
    expect(screen.getByText('Es spam o publicidad')).toBeTruthy()
    expect(screen.queryByText(NOT_EXISTS)).toBeNull()
    fireEvent.click(screen.getByRole('radio', { name: 'El partido' }))
    expect(screen.getByText(NOT_EXISTS)).toBeTruthy()
  })

  it('sin personas a la vista es "Denunciar el partido" y no pregunta qué', async () => {
    render(<ReportEntry matchId="m1" reportMatchAction={ok} />)
    fireEvent.click(screen.getByRole('button', { name: 'Denunciar el partido' }))
    expect(await screen.findByText(NOT_EXISTS)).toBeTruthy()
    expect(screen.queryByText('¿Qué querés denunciar?')).toBeNull()
  })

  it('manda la denuncia de la persona elegida, con su motivo', async () => {
    const reportPlayer = vi.fn(async () => ({ success: true as const }))
    const reportMatch = vi.fn(async () => ({ success: true as const }))
    render(
      <ReportEntry
        matchId="m1"
        people={ana}
        reportMatchAction={reportMatch}
        reportPlayerAction={reportPlayer}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Denunciar' }))
    // Sin elegir qué, no manda nada y lo dice.
    fireEvent.click(await screen.findByRole('button', { name: 'Enviar denuncia' }))
    expect((await screen.findByRole('alert')).textContent).toBe('Elegí qué querés denunciar.')
    fireEvent.click(screen.getByRole('radio', { name: 'Ana P.' }))
    fireEvent.click(screen.getByText('Es spam o publicidad'))
    fireEvent.click(screen.getByRole('button', { name: 'Enviar denuncia' }))
    expect(await screen.findByText('Gracias. Lo vamos a revisar.')).toBeTruthy()
    expect(reportPlayer).toHaveBeenCalledWith('m1', 'p1', 'spam')
    expect(reportMatch).not.toHaveBeenCalled()
  })

  it('el organizador sin nadie más en el plantel no tiene qué denunciar', () => {
    const { container } = render(<ReportEntry matchId="m1" reportPlayerAction={ok} />)
    expect(container.textContent).toBe('')
  })
})

describe('PublishToBoard: "Busco rival" solo si se puede', () => {
  function open(canSeekRival: boolean) {
    render(
      <PublishToBoard
        matchId="m1"
        boardLabel={null}
        whatsappPrefill={null}
        canSeekRival={canSeekRival}
        publishAction={async () => ({ success: true })}
        unpublishAction={ok}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Publicar en RIVAL' }))
  }
  it('con cupo = formato y sin capitán rival aparece junto a "Me faltan jugadores"', () => {
    open(true)
    // Los mismos nombres que las opciones de "Armá tu partido".
    expect(screen.getByText('Me faltan jugadores')).toBeTruthy()
    expect(screen.getByText('Busco rival')).toBeTruthy()
  })
  it('si no se puede (cupo distinto del formato o capitán confirmado) no pregunta qué busca', () => {
    open(false)
    expect(screen.queryByText('Me faltan jugadores')).toBeNull()
    expect(screen.queryByText('Busco rival')).toBeNull()
    expect(screen.getByText('Se publica en partidos abiertos y te piden sumarse.')).toBeTruthy()
    // La misma casilla que en "Armá tu partido", no otro control.
    expect(screen.getByRole('checkbox', { name: 'Se busca arquero' })).toBeTruthy()
  })
  it('no existe "Apagado" y ofrece guardar el número solo si es uno nuevo', () => {
    open(true)
    expect(screen.queryByText('Apagado')).toBeNull()
    expect(screen.queryByLabelText('Guardar este número en mi cuenta')).toBeNull()
    fireEvent.change(screen.getByLabelText('Tu WhatsApp'), { target: { value: '11 5555 1234' } })
    expect(screen.getByLabelText('Guardar este número en mi cuenta')).toBeTruthy()
  })
})

describe('PublishToBoard: un corte de red no rompe la vista', () => {
  const OFFLINE = 'Sin conexión. Fijate si tenés señal o WiFi y probá de nuevo.'
  const down = vi.fn(async () => {
    throw new TypeError('Failed to fetch')
  })

  it('publicar: muestra el error y conserva el WhatsApp tipeado', async () => {
    render(
      <PublishToBoard
        matchId="m1"
        boardLabel={null}
        whatsappPrefill={null}
        canSeekRival
        publishAction={down}
        unpublishAction={ok}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Publicar en RIVAL' }))
    fireEvent.change(screen.getByLabelText('Tu WhatsApp'), { target: { value: '11 5555 1234' } })
    fireEvent.click(screen.getByRole('button', { name: 'Publicar' }))
    expect((await screen.findByRole('alert')).textContent).toBe(OFFLINE)
    expect((screen.getByLabelText('Tu WhatsApp') as HTMLInputElement).value).toBe('11 5555 1234')
  })

  it('sacar del tablón: muestra el error en lugar de caer al boundary', async () => {
    render(
      <PublishToBoard
        matchId="m1"
        boardLabel="Buscamos jugadores"
        whatsappPrefill={null}
        canSeekRival
        publishAction={async () => ({ success: true })}
        unpublishAction={down}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Dejar de publicar' }))
    expect((await screen.findByRole('alert')).textContent).toBe(OFFLINE)
  })
})

describe('PublishToBoard: el aviso de "ya no está publicado" se dice una vez', () => {
  it('aparece al dejar de publicar y no vuelve después de abrir y cerrar el form', async () => {
    const props = {
      matchId: 'm1',
      whatsappPrefill: null,
      canSeekRival: true,
      publishAction: async () => ({ success: true as const }),
      unpublishAction: ok,
    }
    const { rerender } = render(<PublishToBoard {...props} boardLabel="Faltan 3" />)
    fireEvent.click(screen.getByRole('button', { name: 'Dejar de publicar' }))
    await vi.waitFor(() => expect(ok).toHaveBeenCalled())
    // La page vuelve sin publicación.
    rerender(<PublishToBoard {...props} boardLabel={null} />)
    expect(await screen.findByText(/ya no está publicado/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Publicar en RIVAL' }))
    fireEvent.click(screen.getByRole('button', { name: 'Ahora no' }))
    expect(screen.queryByText(/ya no está publicado/)).toBeNull()
  })
})

describe('copy del pedido: una sola fuente', () => {
  const PEDIDO = 'Pedido enviado. Te avisamos por mail si te aceptan.'
  const match = (o: Partial<RivalMyMatch>): RivalMyMatch => ({
    id: 'm1',
    tenantId: 't1',
    tenantName: 'El Vagón',
    tenantSlug: 'el-vagon',
    startsAt: new Date('2099-03-15T00:00:00Z'),
    format: 5,
    capacity: 10,
    level: 'parejo',
    status: 'open',
    seeking: 'players',
    seekingPosition: 'any',
    confirmedCount: 7,
    filledAt: null,
    courtDeclared: false,
    hasStamp: true,
    isOrganizer: false,
    onBoard: true,
    inviteCode: null,
    isHidden: false,
    participantId: 'me',
    myRole: 'player',
    myStatus: 'requested',
    myOrigin: 'board',
    ...o,
  })
  function view(m: RivalMyMatch) {
    render(
      <ParticipantMatchView
        match={m}
        roster={[]}
        contactLink={null}
        now={new Date('2026-03-14T18:30:00Z')}
        leaveAction={ok}
        reportMatchAction={ok}
        reportPlayerAction={ok}
      />,
    )
  }

  it('myStatusLine y la vista del participante dicen lo mismo en "requested"', () => {
    expect(myStatusLine('requested')).toBe(PEDIDO)
    view(match({}))
    expect(screen.getByText(PEDIDO)).toBeTruthy()
  })
  it('retirarse está en pedido, confirmado y banco; el pedido dice "Cancelar pedido"', () => {
    for (const myStatus of ['requested', 'confirmed', 'bench'] as const) {
      cleanup()
      view(match({ myStatus }))
      const name = myStatus === 'requested' ? 'Cancelar pedido' : 'Me bajo'
      expect(screen.getByRole('button', { name }), myStatus).toBeTruthy()
      expect(screen.queryByText(/alguien del banco ocupa tu lugar/), myStatus).toBeNull()
    }
  })
})

describe('PublishToBoard: foco y jerarquía', () => {
  function renderActions() {
    render(
      <OrganizerActions
        matchId="m1"
        shareUrl="https://x/p/abc"
        shareHref="https://wa.me/?text=hola"
        boardLabel={null}
        whatsappPrefill={null}
        canSeekRival={false}
        publishAction={async () => ({ success: true })}
        unpublishAction={ok}
      />,
    )
  }
  it('al abrir lleva el foco al título; al cerrar con "Ahora no" lo devuelve al botón', () => {
    renderActions()
    fireEvent.click(screen.getByRole('button', { name: 'Publicar en RIVAL' }))
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Publicar en RIVAL' }))
    fireEvent.click(screen.getByRole('button', { name: 'Ahora no' }))
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Publicar en RIVAL' }))
  })
  it('con el form abierto "Publicar" es el verde y "Avisar al grupo" baja a secundaria', () => {
    renderActions()
    const share = screen.getByRole('link', { name: /Avisar al grupo/ })
    expect(share.className).toMatch(GREEN)
    fireEvent.click(screen.getByRole('button', { name: 'Publicar en RIVAL' }))
    expect(screen.getByRole('link', { name: /Avisar al grupo/ }).className).not.toMatch(GREEN)
    expect(screen.getByRole('button', { name: 'Publicar' }).className).toMatch(GREEN)
    fireEvent.click(screen.getByRole('button', { name: 'Ahora no' }))
    expect(screen.getByRole('link', { name: /Avisar al grupo/ }).className).toMatch(GREEN)
  })
  it('publicar con éxito (la page trae boardLabel) devuelve el verde a "Avisar al grupo"', () => {
    const props = {
      matchId: 'm1',
      shareUrl: 'https://x/p/abc',
      shareHref: 'https://wa.me/?text=hola',
      whatsappPrefill: null,
      canSeekRival: false,
      publishAction: async () => ({ success: true as const }),
      unpublishAction: ok,
    }
    const { rerender } = render(<OrganizerActions {...props} boardLabel={null} />)
    fireEvent.click(screen.getByRole('button', { name: 'Publicar en RIVAL' }))
    expect(screen.getByRole('link', { name: /Avisar al grupo/ }).className).not.toMatch(GREEN)
    rerender(<OrganizerActions {...props} boardLabel="Faltan 3" />)
    expect(screen.getByRole('link', { name: /Avisar al grupo/ }).className).toMatch(GREEN)
    rerender(<OrganizerActions {...props} boardLabel={null} />)
    expect(screen.getByRole('link', { name: /Avisar al grupo/ }).className).toMatch(GREEN)
  })
})
