'use client'

import { useState } from 'react'
import dynamic from 'next/dynamic'
import { UserPlusIcon } from '@phosphor-icons/react/ssr'
import { Button } from '@/components/ui/button'
import type { StaffActionResult } from './actions'

type InviteAction = (formData: FormData) => Promise<StaffActionResult>

// The Radix Dialog only loads once the admin actually opens the invite form.
// Mounted conditionally (not in the initial tree) so its chunk is not preloaded
// into the Staff route's First Load JS.
const InviteStaffDialog = dynamic(
  () => import('./InviteStaffDialog').then((m) => m.InviteStaffDialog),
  { ssr: false },
)

export function InviteStaffButton({
  inviteAction,
  label = 'Invitar al equipo',
}: {
  inviteAction: InviteAction
  /** Override para el empty state ("Invitar al primer miembro"), evita 2 botones con el mismo nombre accesible. */
  label?: string
}) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button type="button" onClick={() => setOpen(true)}>
        <UserPlusIcon aria-hidden="true" />
        {label}
      </Button>
      {open && <InviteStaffDialog inviteAction={inviteAction} onClose={() => setOpen(false)} />}
    </>
  )
}
