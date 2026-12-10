import { Skeleton } from '@/components/ui/skeleton'
import { WizardShell } from './components/WizardShell'

/**
 * Espera de un paso del alta. Next la dibuja ADENTRO de `layout.tsx`, o sea adentro del
 * `<main>` de `WizardChrome`, que ya pone el rail, el progreso y el fondo. Por eso acá va
 * solo la silueta de la tarjeta de la pregunta: título, bajada, el control y el botón.
 * (Antes dibujaba el asistente entero de nuevo: un rail y un `<main>` adentro del real.)
 */
export default function OnboardingLoading() {
  return (
    <WizardShell>
      <div aria-busy="true">
        <Skeleton className="h-8 w-4/5" label="Cargando el paso…" />
        <Skeleton className="mt-3 h-4 w-3/5" aria-hidden />
        <div className="mt-7 space-y-3">
          <Skeleton className="h-12 w-full rounded-xl" aria-hidden />
          <Skeleton className="h-12 w-full rounded-xl" aria-hidden />
        </div>
        {/* En el celular el botón real va en la barra fija de abajo, no en la tarjeta. */}
        <Skeleton className="mt-8 hidden h-12 w-full rounded-lg md:block" aria-hidden />
      </div>
    </WizardShell>
  )
}
