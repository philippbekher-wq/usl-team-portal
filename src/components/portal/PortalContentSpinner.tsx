import { Loader2 } from 'lucide-react'

/** Loading a tab must leave the shared sidebar and header in place. */
export function PortalContentSpinner() {
  return (
    <div className="flex min-h-[50vh] items-center justify-center">
      <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-label="Loading" />
    </div>
  )
}
