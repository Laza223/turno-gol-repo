import { WhatsappIcon } from '@/components/icons/WhatsappIcon'
import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, within } from 'storybook/test'
import {
  CalendarBlankIcon,
  ClockIcon,
  CreditCardIcon,
  EnvelopeIcon,
  EyeIcon,
  GlobeIcon,
  HandCoinsIcon,
  MoneyIcon,
  ReceiptIcon,
  SignOutIcon,
  StorefrontIcon,
  UsersIcon,
  WalletIcon,
} from '@phosphor-icons/react/ssr'
import { SettingsIndex, type SettingsIndexGroup } from './SettingsIndex'

/**
 * Portada de Ajustes con los valores de un complejo como El Vagón. Los montos
 * de la cuota son los de la fila de `plans` (migr. 090) para 5 canchas: la
 * página real los calcula con `buildPriceBreakdown`, acá van escritos porque
 * la story solo prueba la presentación.
 */
function groups({
  profileGaps = 0,
  problems = false,
}: { profileGaps?: number; problems?: boolean } = {}): SettingsIndexGroup[] {
  return [
    {
      title: 'Lo que ve el jugador',
      lead: 'En tu página y cuando reserva.',
      icon: EyeIcon,
      items: [
        {
          label: 'Reservas por internet',
          effect: 'Si puede reservar solo y con cuánta anticipación.',
          value: 'Sí · 6 días',
          icon: GlobeIcon,
          tone: 'success',
          href: '/settings/reservas',
        },
        {
          label: 'Horarios',
          effect: 'A qué hora abrís cada día y los días que cerrás.',
          value: '08:00 a 01:00',
          icon: ClockIcon,
          href: '/settings/horarios',
        },
        {
          label: 'Asistente de WhatsApp',
          effect: 'Contesta, muestra turnos libres y reserva por vos.',
          value: 'Contesta solo',
          tone: 'success',
          plus: true,
          icon: WhatsappIcon,
          href: '/settings/whatsapp',
        },
        {
          label: 'Página pública',
          effect: 'Fotos, contacto y dónde queda.',
          value:
            profileGaps > 0
              ? profileGaps === 1
                ? 'Le falta 1 cosa'
                : `Le faltan ${profileGaps} cosas`
              : undefined,
          alert: profileGaps > 0,
          icon: StorefrontIcon,
          tone: 'warning',
          href: '/settings/perfil',
        },
      ],
    },
    {
      title: 'Cobrarle al jugador',
      lead: 'La seña de las reservas por internet.',
      icon: MoneyIcon,
      items: [
        {
          label: 'Seña',
          effect: 'Cuánto paga al reservar y cuándo se le devuelve.',
          value: '30 %',
          icon: HandCoinsIcon,
          tone: 'success',
          href: '/settings/reservas#sena',
        },
        {
          label: 'Mercado Pago para cobrar la seña',
          effect: 'Donde te entra esa plata.',
          value: problems ? 'Sin conectar' : 'Conectado',
          icon: WalletIcon,
          tone: problems ? 'warning' : 'success',
          href: '/settings/reservas#mercado-pago',
        },
      ],
    },
    {
      title: 'Lo que pagás a TurnoGol',
      lead: 'Tu cuota por cancha.',
      icon: ReceiptIcon,
      items: [
        {
          label: 'Cuota y pagos',
          effect: '$ 30.000 por cancha por mes.',
          value: problems ? 'Te diste de baja' : '$ 150.000 por mes',
          icon: ReceiptIcon,
          tone: problems ? 'destructive' : 'success',
          href: '/settings/facturacion',
        },
        {
          label: 'Cuenta de Mercado Pago con la que pagás',
          effect: 'A qué cuenta te cobramos.',
          icon: CreditCardIcon,
          href: '/settings/facturacion#cuenta-mp',
        },
        {
          label: 'Dar de baja TurnoGol',
          effect: 'Qué pasa y hasta cuándo seguís.',
          icon: SignOutIcon,
          href: '/settings/facturacion#baja',
        },
      ],
    },
    {
      title: 'Vos y tu equipo',
      lead: 'Quién entra y qué le llega.',
      icon: UsersIcon,
      items: [
        {
          label: 'Equipo',
          effect: 'Sumar un encargado o sacarlo.',
          value: '2 personas',
          icon: UsersIcon,
          href: '/settings/equipo',
        },
        {
          label: 'Email para entrar',
          effect: 'Con el que entrás a TurnoGol.',
          value: 'dueno@elvagon.com.ar',
          icon: EnvelopeIcon,
          plainValue: true,
          href: '/settings/equipo#tu-usuario',
        },
        {
          label: 'Resumen semanal',
          effect: 'Lo que entró en la semana, los lunes a las 8.',
          value: 'Por email',
          icon: CalendarBlankIcon,
          href: '/settings/equipo#tu-usuario',
        },
      ],
    },
  ]
}

const meta = {
  title: 'Admin/Settings/SettingsIndex',
  component: SettingsIndex,
  parameters: { layout: 'padded' },
  args: { groups: groups() },
} satisfies Meta<typeof SettingsIndex>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    // Cuatro grupos por consecuencia, cada uno con nombre accesible propio. Por
    // nombre y no contando regiones: el visor de toasts del decorator es otra.
    for (const name of [
      'Lo que ve el jugador',
      'Cobrarle al jugador',
      'Lo que pagás a TurnoGol',
      'Vos y tu equipo',
    ]) {
      await expect(canvas.getByRole('region', { name })).toBeVisible()
    }
    await expect(canvas.getByRole('link', { name: /Seña.*30 %/ })).toHaveAttribute(
      'href',
      '/settings/reservas#sena',
    )
  },
}

/** Sin MercadoPago, de baja y con la página incompleta: los tonos de alerta. */
export const Problemas: Story = {
  args: { groups: groups({ profileGaps: 2, problems: true }) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(
      canvas.getByRole('link', { name: /Mercado Pago para cobrar.*Sin conectar/ }),
    ).toBeVisible()
    await expect(
      canvas.getByRole('link', { name: /Cuota y pagos.*Te diste de baja/ }),
    ).toBeVisible()
  },
}

/** A la página pública le falta algo: el renglón lleva franja ámbar y lo dice a la derecha. */
export const PaginaIncompleta: Story = {
  args: { groups: groups({ profileGaps: 2 }) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(
      canvas.getByRole('link', { name: /Página pública.*Le faltan 2 cosas/ }),
    ).toBeVisible()
  },
}
