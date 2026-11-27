// League compensation histogram for the caller's league, broken down by
// primary position so the portal can filter positions without refetching.
//
// Only aggregate counts leave this function; player rows (which carry personal
// and payroll data) never do. The league comes from the caller's own team
// record, never from the request, so clubs only see their own league.

import { first, formulaString, listRecords, TABLES, VIEWS } from '../_shared/airtable.ts'
import { corsHeaders, json } from '../_shared/http.ts'
import { getCallerTeam, getTeamLeague } from '../_shared/team.ts'

const METRICS = {
  base_compensation: 'Base Compensation Range',
  salary: 'Salary Range',
} as const
type Metric = keyof typeof METRICS

const PLAYER_FIELDS = { league: 'League Name', position: 'Primary Position Name' } as const
const POSITION_FIELDS = { name: 'Position', category: 'General Positional Category' } as const
const CATEGORY_ORDER = ['Goalkeeper', 'Defender', 'Midfielder', 'Attacker', 'Sweeper']

/** Key used in `counts` for players without a primary position. */
const UNASSIGNED = '__unassigned__'

type Band = { label: string; min: number; max: number | null }
type Histogram = {
  league: string
  positions: { name: string; category: string | null }[]
  bands: Band[]
  /** Players per band (aligned with `bands`), keyed by primary position name. */
  counts: Record<string, number[]>
}

// Per-isolate cache; Airtable pagination over hundreds of players is slow.
const CACHE_TTL_MS = 5 * 60_000
const cache = new Map<string, { at: number; value: Histogram }>()
/** Parses "$4,000-4,499" or "$9,999+" into numeric bounds. */
function parseBand(label: string): Band | null {
  const numbers = label.match(/[\d,]+/g)?.map((n) => Number(n.replaceAll(',', '')))
  if (!numbers?.length) return null
  if (label.trim().endsWith('+')) return { label, min: numbers[0] + 1, max: null }
  return { label, min: numbers[0], max: numbers[1] ?? null }
}

async function buildHistogram(league: string, metric: Metric): Promise<Histogram> {
  const rangeField = METRICS[metric]
  const [players, positionRecords] = await Promise.all([
    listRecords(TABLES.players, {
      view: VIEWS.playersForDashboards,
      fields: [rangeField, PLAYER_FIELDS.league, PLAYER_FIELDS.position],
      filterByFormula: `ARRAYJOIN({${PLAYER_FIELDS.league}}) = ${formulaString(league)}`,
    }),
    listRecords(TABLES.positions, { fields: Object.values(POSITION_FIELDS) }),
  ])

  const bandsByLabel = new Map<string, Band>()
  for (const p of players) {
    const label = p.fields[rangeField]
    if (typeof label === 'string' && !bandsByLabel.has(label)) {
      const band = parseBand(label)
      if (band) bandsByLabel.set(label, band)
    }
  }
  const bands = [...bandsByLabel.values()].sort((a, b) => a.min - b.min)
  const index = new Map(bands.map((b, i) => [b.label, i]))

  const counts: Record<string, number[]> = {}
  for (const p of players) {
    const i = index.get(p.fields[rangeField] as string)
    if (i === undefined) continue
    const key = first<string>(p.fields[PLAYER_FIELDS.position]) ?? UNASSIGNED
    counts[key] ??= new Array(bands.length).fill(0)
    counts[key][i]++
  }

  const positions = positionRecords
    .map((r) => ({
      name: r.fields[POSITION_FIELDS.name] as string,
      category: (r.fields[POSITION_FIELDS.category] as string | undefined) ?? null,
    }))
    .filter((p) => p.name)
    .sort(
      (a, b) =>
        CATEGORY_ORDER.indexOf(a.category ?? '') - CATEGORY_ORDER.indexOf(b.category ?? '') ||
        a.name.localeCompare(b.name),
    )

  return { league, positions, bands, counts }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  const metric = (new URL(req.url).searchParams.get('metric') ?? 'base_compensation') as Metric
  if (!(metric in METRICS)) return json({ error: 'unknown_metric' }, 400)

  const team = await getCallerTeam(req, 'compensation_overview', true)
  if (team instanceof Response) return team

  try {
    const league = await getTeamLeague(team.airtableRecId)
    if (!league) return json({ error: 'no_league' }, 404)

    const key = `${metric}:${league}`
    const cached = cache.get(key)
    if (cached && Date.now() - cached.at < CACHE_TTL_MS) return json(cached.value)

    const value = await buildHistogram(league, metric)
    cache.set(key, { at: Date.now(), value })
    return json(value)
  } catch (error) {
    console.error('histogram failed', error)
    return json({ error: 'airtable_failed' }, 502)
  }
})
