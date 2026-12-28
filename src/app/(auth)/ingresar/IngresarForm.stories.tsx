import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn, userEvent, waitFor, within } from 'storybook/test'
import { paintedContrast } from '@/test/contrast'
import { pendingAction } from '@/test/pending-action'
import { IngresarForm, type PlayerLoginAction } from './IngresarForm'
import './ingresar.css'
import '@/components/booking/reserva.css'

const noopGoogleAction = fn(async () => {})

type PlayerLoginState = Awaited<ReturnType<PlayerLoginAction>>

/**
 * La Server Action entra por prop (ver el comentario en IngresarForm.tsx).
 * El decorator aplica el contenedor de `/ingresar` (`ig-login` + `data-portal-glass`).
 */
const meta = {
  title: 'Auth/IngresarForm',
  component: IngresarForm,
  args: { googleAction: noopGoogleAction },
  parameters: {
    layout: 'fullscreen',
    nextjs: { appDirectory: true, navigation: { pathname: '/ingresar' } },
  },
  decorators: [
    (Story) => (
      <div data-auth-frame data-portal-glass className="ig-login">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof IngresarForm>

export default meta
type Story = StoryObj<typeof meta>

// Los botones del formulario (la cabecera tiene el botón de tema, que queda afuera).
const buttonNames = (root: HTMLElement) =>
  within(root)
    .getAllByRole('button')
    .filter((b) => !b.closest('header'))
    .map((b) => b.textContent)

const expectTouchTarget = async (link: HTMLElement) => {
  const fragments = Array.from(link.getClientRects())
  await expect(fragments.length).toBeGreaterThan(0)
  for (const fragment of fragments) {
    await expect(fragment.height).toBeGreaterThanOrEqual(44)
  }
}

/** "Entrar a mi panel" → /login y "Registrar mi complejo" → /register, cada uno con 44 px de toque. */
const expectComplejoLinks = async (root: HTMLElement) => {
  const canvas = within(root)
  const panel = canvas.getByRole('link', { name: 'Entrar a mi panel' })
  await expect(panel).toHaveAttribute('href', '/login')
  await expectTouchTarget(panel)
  const register = canvas.getByRole('link', { name: 'Registrar mi complejo' })
  await expect(register).toHaveAttribute('href', '/register')
  await expectTouchTarget(register)
}

export const Idle: Story = {
  args: { action: fn(async () => ({ status: 'idle' as const })) },
  play: async ({ canvasElement }) => {
    await expect(buttonNames(canvasElement)).toEqual(['Continuar con Google', 'Mandame el link'])
    const terms = within(canvasElement).getByRole('link', { name: /Términos y condiciones/ })
    await expect(terms).toHaveAttribute('href', '/terminos')
    await expectTouchTarget(terms)
    await expectComplejoLinks(canvasElement)
    const email = within(canvasElement).getByLabelText('Email')
    await expect(email).toHaveAttribute('placeholder', 'vos@email.com')
    await expect(await paintedContrast(email, '::placeholder')).toBeGreaterThanOrEqual(4.5)
  },
}

/** Instagram, Facebook o TikTok: primero el email y debajo el acceso para abrir el navegador. */
export const NavegadorInterno: Story = {
  args: { action: fn(async () => ({ status: 'idle' as const })), inAppBrowser: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(buttonNames(canvasElement)).toEqual(['Mandame el link', 'Continuar con Google'])
    await expect(
      canvas.getByText('Te abrimos tu navegador para que entres con Google.'),
    ).toBeVisible()
  },
}

/** ?deleted=1: aviso de cuenta eliminada (DeleteAccountForm → /ingresar?deleted=1). */
export const CuentaEliminada: Story = {
  parameters: {
    nextjs: { appDirectory: true, navigation: { pathname: '/ingresar', query: { deleted: '1' } } },
  },
  args: { action: fn(async () => ({ status: 'idle' as const })) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByText('Tu cuenta fue eliminada')).toBeInTheDocument()
  },
}

export const Error: Story = {
  args: {
    action: fn(async () => ({
      status: 'error' as const,
      message: 'Ingresá un email válido.',
    })),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: 'Mandame el link' }))
    await expect(await canvas.findByRole('alert')).toHaveTextContent('Ingresá un email válido.')
    await expect(canvas.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true')
  },
}

const enviando = pendingAction<PlayerLoginState>({ status: 'idle' })

export const Enviando: Story = {
  args: {
    action: fn(enviando.action),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.type(canvas.getByLabelText(/email/i), 'tomas@example.com')
    await userEvent.click(canvas.getByRole('button', { name: 'Mandame el link' }))
    try {
      await expect(await canvas.findByText('Enviando…')).toBeInTheDocument()
      const pending = canvas.getByRole('button', { name: /envia/i })
      await expect(getComputedStyle(pending).opacity).toBe('1')
      await expect(pending).toHaveAttribute('aria-busy', 'true')
      await expect(pending).toBeDisabled()
    } finally {
      await enviando.release()
    }
  },
}

export const Enviado: Story = {
  args: {
    action: fn(async () => ({ status: 'sent' as const, email: 'tomas.ibanez@example.com' })),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: 'Mandame el link' }))
    const title = await canvas.findByRole('heading', { level: 1, name: 'Revisá tu email' })
    await waitFor(() => expect(title).toHaveFocus())
    await expect(canvas.getByText('tomas.ibanez@example.com').closest('p')).toHaveTextContent(
      'Te mandamos un link a tomas.ibanez@example.com para entrar sin contraseña.',
    )
    const resend = canvas.getByRole('button', { name: /^Reenviar en \d+ s$/ })
    await expect(resend).toBeDisabled()
    await expect(await paintedContrast(resend)).toBeGreaterThanOrEqual(4.5)
    await expect(canvas.getByRole('button', { name: 'Usar otro email' })).toBeEnabled()
    await expectComplejoLinks(canvasElement)
  },
}

/** En el navegador interno el bloque de enviado no ofrece Google: puede no abrir. */
export const EnviadoNavegadorInterno: Story = {
  args: {
    action: fn(async () => ({ status: 'sent' as const, email: 'tomas.ibanez@example.com' })),
    inAppBrowser: true,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: 'Mandame el link' }))
    await canvas.findByRole('heading', { level: 1, name: 'Revisá tu email' })
    await expect(canvas.queryByRole('button', { name: 'Continuar con Google' })).toBeNull()
  },
}

/** Sin conexión la action rechaza: mensaje en el formulario, email conservado, sin cartel de error. */
export const SinConexion: Story = {
  args: {
    action: fn(async () => {
      throw new TypeError('Failed to fetch')
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.type(canvas.getByLabelText('Email'), 'tomas@example.com')
    await userEvent.click(canvas.getByRole('button', { name: 'Mandame el link' }))
    await expect(await canvas.findByRole('alert')).toHaveTextContent(
      'No pudimos mandar el link. Fijate tu conexión y probá de nuevo.',
    )
    const email = canvas.getByLabelText('Email')
    await expect(email).toHaveValue('tomas@example.com')
    await expect(email).not.toHaveAttribute('aria-invalid')
    await expect(canvas.getByRole('button', { name: 'Mandame el link' })).toBeEnabled()
  },
}

export const EnviadoEmailLargo: Story = {
  args: {
    action: fn(async () => ({
      status: 'sent' as const,
      email:
        'nombre.apellido.con.muchos.puntos.y.palabras@un-dominio-institucional-muy-largo.com.ar',
    })),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: 'Mandame el link' }))
    await canvas.findByRole('heading', { level: 1, name: 'Revisá tu email' })
    const root = canvasElement.ownerDocument.documentElement
    await expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth)
  },
}

export const UsarOtroEmail: Story = {
  args: {
    action: fn(async () => ({ status: 'sent' as const, email: 'tomas.ibanez@example.com' })),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: 'Mandame el link' }))
    await userEvent.click(await canvas.findByRole('button', { name: 'Usar otro email' }))
    const email = canvas.getByLabelText('Email')
    await waitFor(() => expect(email).toHaveFocus())
    await expect(email).toHaveValue('tomas.ibanez@example.com')
  },
}
