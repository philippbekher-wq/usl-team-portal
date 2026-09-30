import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { formatCurrency } from '@/lib/format'

type StatCardProps = {
  label: string
  /** undefined while loading, null when Airtable has no value. */
  value: number | null | undefined
}

export function StatCard({ label, value }: StatCardProps) {
  const [whole, cents] = value == null ? ['—', null] : formatCurrency(value).split('.')

  return (
    <Card className="group relative overflow-hidden bg-gradient-subtle p-5 transition-smooth hover:-translate-y-0.5 hover:shadow-glow">
      <div className="absolute inset-x-0 top-0 h-[3px] bg-gradient-accent" />
      <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        {label}
      </p>
      {value === undefined ? (
        <Skeleton className="mt-2 h-11 w-44" />
      ) : (
        <p className="mt-2 font-display text-[2.75rem] font-bold leading-none tracking-tight tabular-nums text-primary">
          {whole}
          {cents && <span className="text-2xl text-muted-foreground">.{cents}</span>}
        </p>
      )}
    </Card>
  )
}
