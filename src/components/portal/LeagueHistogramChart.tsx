import { useMemo, useState } from 'react'

import { CompensationChart, type Band } from '@/components/portal/CompensationChart'
import { PositionSelect } from '@/components/portal/PositionSelect'
import { FunctionError, useCompensationHistogram, type HistogramMetric } from '@/lib/queries'

type LeagueHistogramChartProps = {
  metric: HistogramMetric
  title: string
  teamName: string
  teamAverage: number | null
}

/** Live league compensation histogram from Airtable, filterable by primary position. */
export function LeagueHistogramChart({ metric, title, teamName, teamAverage }: LeagueHistogramChartProps) {
  const histogram = useCompensationHistogram(metric)
  const [positions, setPositions] = useState<string[]>([])

  const totals = useMemo(() => {
    const out: Record<string, number> = {}
    for (const [position, counts] of Object.entries(histogram.data?.counts ?? {})) {
      out[position] = counts.reduce((a, b) => a + b, 0)
    }
    return out
  }, [histogram.data])

  // No selection means every player in the league, including those without a position.
  const bands: Band[] = useMemo(() => {
    const data = histogram.data
    if (!data) return []
    const keys = positions.length ? positions : Object.keys(data.counts)
    return data.bands.map((band, i) => ({
      ...band,
      players: keys.reduce((sum, key) => sum + (data.counts[key]?.[i] ?? 0), 0),
    }))
  }, [histogram.data, positions])

  const playerCount = bands.reduce((sum, b) => sum + b.players, 0)
  const status = histogram.isPending
    ? 'loading'
    : histogram.isError
      ? histogram.error instanceof FunctionError && histogram.error.code === 'no_league'
        ? 'no_league'
        : 'error'
      : playerCount === 0
        ? 'empty'
        : undefined

  return (
    <CompensationChart
      title={title}
      bands={bands}
      teamName={teamName}
      teamAverage={teamAverage}
      status={status}
      onRetry={() => histogram.refetch()}
      toolbar={
        <div className="flex items-start justify-between gap-4">
          <PositionSelect
            positions={histogram.data?.positions ?? []}
            totals={totals}
            value={positions}
            onChange={setPositions}
            disabled={!histogram.data}
          />
          {histogram.data && (
            <span className="shrink-0 pt-2 text-xs tabular-nums text-muted-foreground">
              {playerCount} {playerCount === 1 ? 'player' : 'players'}
            </span>
          )}
        </div>
      }
    />
  )
}
