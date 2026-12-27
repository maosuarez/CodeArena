import { Skeleton } from "@/components/ui/skeleton"

/** La forma del inicio mientras se recupera la sesión. */
export function HomeSkeleton() {
  return (
    <div aria-busy="true" className="space-y-8">
      <div className="mx-auto grid max-w-4xl gap-6 md:grid-cols-2"><Skeleton className="h-72" /><Skeleton className="h-72" /></div>
      <div className="grid gap-5 md:grid-cols-2"><Skeleton className="h-80" /><Skeleton className="h-80" /></div>
    </div>
  )
}
