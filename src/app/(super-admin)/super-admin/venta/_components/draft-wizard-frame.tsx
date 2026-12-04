'use client'

import { SignupFrame } from '@/app/onboarding/components/SignupFrame'
import { WizardMotionProvider } from '@/app/onboarding/motion-provider'

/**
 * Marco de los pasos del alta (vidrio oscuro y animaciones) adentro del panel del
 * super admin: la carga del borrador usa los mismos componentes que el dueño ve en
 * `/onboarding`, así que se ve igual que el producto.
 */
export function DraftWizardFrame({ children }: { children: React.ReactNode }) {
  return (
    <WizardMotionProvider>
      <SignupFrame className="min-h-0 overflow-hidden rounded-2xl">{children}</SignupFrame>
    </WizardMotionProvider>
  )
}
