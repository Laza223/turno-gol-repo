import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { useState } from 'react'
import { expect, fn, userEvent, waitFor, within } from 'storybook/test'
import type {
  BlockPersonAction,
  PersonInfoAction,
  ReportPersonAction,
  UnblockPersonAction,
} from '../safety-actions'
import { StadiumRoot } from '../stadium/StadiumRoot'
import { DotsButton, NameReportSheet, PersonMenuSheet, type SafetyActions } from './PersonSheets'

// Personas inventadas.
const info = (over: { blockId?: string; canReportNoShow?: boolean } = {}) =>
  fn<PersonInfoAction>(async () => ({
    success: true as const,
    info: {
      nickname: 'Rulo',
      blockId: over.blockId ?? null,
      canReportNoShow: over.canReportNoShow ?? false,
    },
  }))

const safety = (over: Partial<SafetyActions> = {}): SafetyActions => ({
  info: info(),
  block: fn<BlockPersonAction>(async () => ({ success: true as const })),
  unblock: fn<UnblockPersonAction>(async () => ({ success: true as const })),
  report: fn<ReportPersonAction>(async () => ({ success: true as const })),
  ...over,
})

const meta = {
  title: 'Player/Rival/Fase1/BloquearYDenunciar',
  component: PersonMenuSheet,
  parameters: { layout: 'fullscreen', nextjs: { appDirectory: true } },
  args: {
    person: { kind: 'entry', ref: '11111111-1111-4111-8111-111111111111', code: 'ABCDEFGH2345' },
    name: 'Rulo',
    safety: safety(),
    onClose: fn(),
  },
  decorators: [
    (Story) => (
      <StadiumRoot>
        <Story />
      </StadiumRoot>
    ),
  ],
} satisfies Meta<typeof PersonMenuSheet>

export default meta
type Story = StoryObj<typeof meta>

/** Las hojas se dibujan en un portal, fuera del canvas. */
const page = () => within(document.body)

const ready = async (name: string) => {
  const button = await page().findByRole('button', { name })
  await waitFor(() => expect(button).toBeEnabled())
  return button
}

export const Menu: Story = {
  play: async () => {
    await ready('Denunciar')
    await expect(page().getByRole('button', { name: 'Bloquear' })).toBeEnabled()
  },
}

export const Denunciar: Story = {
  args: { safety: safety({ info: info({ canReportNoShow: true }) }) },
  play: async ({ args }) => {
    await userEvent.click(await ready('Denunciar'))
    await expect(page().getAllByRole('radio')).toHaveLength(5)
    const send = page().getByRole('button', { name: 'Enviar denuncia' })
    await expect(send).toBeDisabled()
    await userEvent.click(page().getByText('Entró por un aviso y no vino'))
    await expect(page().getByRole('switch', { name: /Bloquear también/ })).toBeChecked()
    await userEvent.click(send)
    await waitFor(() =>
      expect(args.safety!.report).toHaveBeenCalledWith({
        target: args.person,
        reason: 'no_show_search',
        alsoBlock: true,
      }),
    )
  },
}

export const DenunciaEnviada: Story = {
  play: async () => {
    await userEvent.click(await ready('Denunciar'))
    await userEvent.click(page().getByText('Me molesta por WhatsApp'))
    await userEvent.click(page().getByRole('button', { name: 'Enviar denuncia' }))
    await expect(
      await page().findByRole('heading', { name: 'Recibimos tu denuncia' }),
    ).toBeVisible()
  },
}

export const Bloquear: Story = {
  play: async ({ args }) => {
    await userEvent.click(await ready('Bloquear'))
    await expect(await page().findByRole('heading', { name: '¿Bloquear a Rulo?' })).toBeVisible()
    await userEvent.click(page().getByRole('button', { name: 'Bloquear' }))
    await waitFor(() => expect(args.safety!.block).toHaveBeenCalledWith(args.person))
    await expect(
      await page().findByRole('heading', { name: 'Listo, bloqueaste a Rulo' }),
    ).toBeVisible()
    await expect(args.onClose).not.toHaveBeenCalled()
  },
}

export const YaBloqueado: Story = {
  args: { safety: safety({ info: info({ blockId: '22222222-2222-4222-8222-222222222222' }) }) },
  play: async () => {
    await expect(await page().findByRole('button', { name: 'Desbloquear' })).toBeVisible()
    await expect(page().queryByRole('button', { name: 'Bloquear' })).toBeNull()
  },
}

export const NombreQueOfende: Story = {
  render: (args) => (
    <NameReportSheet
      options={[
        {
          label: 'Denunciar el nombre del grupo',
          name: 'Los de siempre',
          target: { kind: 'fijo', ref: null, code: 'ABCDEFGH2345' },
        },
      ]}
      safety={args.safety!}
      onClose={args.onClose}
    />
  ),
  play: async () => {
    await expect(await page().findByRole('heading', { name: '¿El nombre ofende?' })).toBeVisible()
    await expect(page().getByRole('button', { name: 'Enviar denuncia' })).toBeEnabled()
  },
}

/** Cerrar en el segundo paso devuelve el foco a los tres puntos. */
export const FocoVuelve: Story = {
  render: function Abrible(args) {
    const [open, setOpen] = useState(false)
    return (
      <>
        <DotsButton name="Rulo" onClick={() => setOpen(true)} />
        {open ? <PersonMenuSheet {...args} onClose={() => setOpen(false)} /> : null}
      </>
    )
  },
  play: async ({ canvasElement }) => {
    const dots = within(canvasElement).getByRole('button', { name: 'Opciones de Rulo' })
    await userEvent.click(dots)
    await userEvent.click(await ready('Denunciar'))
    await page().findByRole('heading', { name: 'Denunciar a Rulo' })
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(dots).toHaveFocus())
  },
}
