import { useId, type ReactNode } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
} from 'recharts'
import type { NameType, ValueType } from 'recharts/types/component/DefaultTooltipContent'
import { AlertTriangle, Loader2 } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { formatCurrency } from '@/lib/format'

export type Band = {
  /** Display label from the source, e.g. "$4,000-4,499". */
  label?: string
  /** Lower bound of the band in USD per month. */
  min: number
  /** Upper bound (inclusive), or null for the open-ended top band. */
  max: number | null
  players: number
}

type CompensationChartProps = {
  title: string
  bands: Band[]
  teamName: string
  teamAverage: number | null
  /** Controls rendered above the plot, e.g. filters. */
  toolbar?: ReactNode
  status?: 'loading' | 'error' | 'empty' | 'no_league'
  onRetry?: () => void
}

type Datum = Band & { key: string; isTeamBand: boolean; teamLabel: string | null }

const compact = (value: number) => `$${value / 1000}k`

const bandLabel = (band: Band) =>
  band.label ??
  (band.max === null
    ? `${formatCurrency(band.min).replace('.00', '')}+`
    : `${formatCurrency(band.min).replace('.00', '')} – ${formatCurrency(band.max).replace('.00', '')}`)

function BandTooltip({ active, payload }: TooltipContentProps<ValueType, NameType>) {
  if (!active || !payload?.length) return null
  const datum = payload[0].payload as Datum
  return (
    <div className="rounded-lg border bg-popover px-3 py-2 text-xs shadow-soft">
      <p className="font-medium text-popover-foreground">{bandLabel(datum)}</p>
      <p className="mt-0.5 tabular-nums text-muted-foreground">
        <span className="font-semibold text-popover-foreground">{datum.players}</span> players
        {datum.isTeamBand && ' · your club average'}
      </p>
    </div>
  )
}

export function CompensationChart({
  title,
  bands,
  teamName,
  teamAverage,
  toolbar,
  status,
  onRetry,
}: CompensationChartProps) {
  const gradientId = `bars-${useId().replace(/[^a-zA-Z0-9]/g, '')}`
  const data: Datum[] = bands.map((band, i) => {
    // Bands are whole dollars ($4,000-4,499); compare against the next band's
    // start so averages with cents (e.g. 4,499.50) still land in a band.
    const next = bands[i + 1]
    const isTeamBand =
      teamAverage !== null && teamAverage >= band.min && (!next || teamAverage < next.min)
    return {
      ...band,
      key: band.max === null ? `${compact(band.min)}+` : compact(band.min),
      isTeamBand,
      teamLabel: isTeamBand ? 'You' : null,
    }
  })

  return (
    <Card>
      <CardHeader className="flex-row items-start justify-between gap-4 space-y-0">
        <CardTitle>{title}</CardTitle>
        <ul className="flex shrink-0 items-center gap-4 pt-1 text-xs text-muted-foreground">
          <li className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-primary-glow" /> League
          </li>
          <li className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-accent" /> Your avg band
          </li>
        </ul>
      </CardHeader>
      <CardContent>
        {toolbar && <div className="mb-4">{toolbar}</div>}
        <div className="relative h-72">
          {status && (
            <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 rounded-lg bg-card/80 text-sm text-muted-foreground">
              {status === 'loading' && (
                <span className="flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" /> Loading players…
                </span>
              )}
              {status === 'empty' && <span>No players match the selected positions.</span>}
              {status === 'no_league' && <span>This team has no league set in Airtable yet.</span>}
              {status === 'error' && (
                <>
                  <span className="flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 text-destructive" /> Couldn&apos;t load this chart.
                  </span>
                  {onRetry && (
                    <Button variant="outline" size="sm" onClick={onRetry}>
                      Try again
                    </Button>
                  )}
                </>
              )}
            </div>
          )}
          {teamName && (
            <p
              aria-hidden="true"
              className="pointer-events-none absolute right-2 top-1 z-10 select-none text-[11px] text-muted-foreground/60"
            >
              Confidential data of {teamName}
            </p>
          )}
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 36, right: 4, bottom: 0, left: -12 }} barCategoryGap={2}>
              <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="hsl(var(--primary-glow))" />
                  <stop offset="100%" stopColor="hsl(var(--primary))" />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke="hsl(var(--chart-grid))" />
              <XAxis
                dataKey="key"
                tickLine={false}
                axisLine={{ stroke: 'hsl(var(--border))' }}
                interval={0}
                angle={-40}
                textAnchor="end"
                height={44}
                tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 11 }}
              />
              <YAxis
                allowDecimals={false}
                tickLine={false}
                axisLine={false}
                width={44}
                tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 11 }}
              />
              <Tooltip
                cursor={{ fill: 'hsl(var(--secondary))', opacity: 0.6 }}
                content={BandTooltip}
              />
              <Bar dataKey="players" radius={[4, 4, 0, 0]} maxBarSize={36}>
                {data.map((d) => (
                  <Cell key={d.key} fill={d.isTeamBand ? 'hsl(var(--accent))' : `url(#${gradientId})`} />
                ))}
                {/* The label value lives on the datum itself, so it always sits on the
                    team's bar; index-based lookups drift when empty bands are skipped. */}
                <LabelList
                  dataKey="teamLabel"
                  position="top"
                  offset={8}
                  className="fill-foreground text-[11px] font-semibold"
                />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </CardContent>
    </Card>
  )
}
