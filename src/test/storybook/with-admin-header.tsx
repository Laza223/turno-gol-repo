import type { Decorator } from '@storybook/nextjs-vite'

/**
 * La barra de arriba del panel, para las stories de pantallas que cuelgan ahí su nombre, la
 * flecha de volver o la acción (`AdminTitleBar`, encabezados 2026-12-06). Sin el hueco
 * `#admin-header-slot` el portal no dibuja nada y la story mostraba la pantalla sin
 * encabezado ni botón principal. Misma altura y fondo que `AdminHeader`, sin el logo.
 *
 * El id va escrito (es `ADMIN_HEADER_SLOT_ID`): importar un valor de un módulo `'use client'`
 * desde acá lo prohíbe `server-no-importa-valores-de-modulos-client.test.ts`.
 */
export const withAdminHeader: Decorator = (Story) => (
  <div className="space-y-4">
    <div className="group/header flex h-[60px] items-center gap-4 border-b border-border bg-card px-4 sm:px-6">
      <div id="admin-header-slot" className="flex min-w-0 flex-1 items-center gap-3" />
    </div>
    <Story />
  </div>
)
