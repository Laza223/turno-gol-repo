// Discriminated union de los 3 tipos de usuario auteticado.
// `id` siempre es el supabase auth.users.id.
// `staffUserId` / `playerId` apuntan a nuestras tablas globales.

export type StaffUser = {
  type: 'staff'
  id: string
  email: string
  staffUserId: string | null
  tenantId: string | null
  role: 'admin'
  // app_metadata.force_password_change: tras un reset del SuperAdmin el staff
  // entra con contraseña temporal y debe cambiarla. El layout del admin lo
  // empuja a /reset-password mientras el flag esté. Ausente en impersonación.
  forcePasswordChange?: boolean
}

export type PlayerUser = {
  type: 'player'
  id: string
  playerId: string
  email: string
}

export type SystemAdminUser = {
  type: 'system_admin'
  id: string
  email: string
  systemAdminId: string
}

// Vendedor de TurnoGol (docs/producto/vendedores-y-referidos.md): no es staff de
// ningún complejo ni super admin. Claims `is_seller` + `seller_id`, que solo
// escribe el servidor al darlo de alta desde /super-admin/vendedores.
export type SellerUser = {
  type: 'seller'
  id: string
  email: string
  sellerId: string
  // Lo da de alta el super admin con una contraseña temporal: la cambia al entrar.
  forcePasswordChange: boolean
}

export type AuthUser = StaffUser | PlayerUser | SystemAdminUser | SellerUser
