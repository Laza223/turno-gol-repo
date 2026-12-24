import { Skeleton } from '@/components/ui/skeleton'
import './account.css'

export default function Loading() {
  return (
    <div className="acct" role="status" aria-label="Cargando…">
      <div className="acct-hero">
        <div className="acct-player mt-auto">
          <Skeleton className="size-[61px] rounded-full" />
          <Skeleton className="h-6 w-36" />
        </div>
      </div>
      <div className="acct-tabs h-[50px]" />
      <div className="acct-body">
        <Skeleton className="my-3 h-5 w-40" />
        <Skeleton className="mt-[18px] h-[130px] rounded-[18px]" />
        <Skeleton className="mt-6 mb-4 h-5 w-32" />
        {[0, 1, 2].map((n) => (
          <Skeleton key={n} className="my-3 h-[34px]" />
        ))}
      </div>
    </div>
  )
}
