// Players in the caller's league: names, teams and contract/option dates only.
// Compensation and personal fields are never requested. The league comes from
// the caller's own team record.
//
// Returns the whole league list in one response (a few hundred small rows);
// the portal searches and paginates in the browser. Server-side paging was
// tried, but each request usually lands on a fresh isolate and pays the full
// Airtable round trip (~2s), which is too slow for search-as-you-type.

import { first, formulaString, listRecords, TABLES, VIEWS } from '../_shared/airtable.ts'
import { corsHeaders, json } from '../_shared/http.ts'
import { getCallerTeam, getTeamLeague } from '../_shared/team.ts'

const FIELDS = {
  name: 'Full Name',
  team: 'Current Team Name',
  contractEnd: 'Active Contract End Date (Formated Date)',
  optionNumber: 'Current Contract Option Number',
  firstOptionEnd: 'First Option Term End Date (Formated Date)',
  secondOptionEnd: 'Second Option Term End Date (Formated Date)',
  league: 'League Name',
} as const

type PlayerRow = {
  name: string
  team: string | null
  contractEnd: string | null
  optionNumber: string | null
  firstOptionEnd: string | null
  secondOptionEnd: string | null
}

// Per-isolate cache; saves the Airtable round trip when an isolate is reused.
const CACHE_TTL_MS = 5 * 60_000
const cache = new Map<string, { at: number; players: PlayerRow[] }>()

/** Airtable formulas render missing dates as "-". */
const text = (value: unknown): string | null => {
  const v = first<string>(value)
  if (v === undefined || v === null) return null
  const s = String(v).trim()
  return s === '' || s === '-' ? null : s
}

async function loadPlayers(league: string): Promise<PlayerRow[]> {
  const cached = cache.get(league)
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.players

  const { league: leagueField, ...displayFields } = FIELDS
  const records = await listRecords(TABLES.players, {
    view: VIEWS.playersForDashboards,
    fields: Object.values(displayFields),
    filterByFormula: `ARRAYJOIN({${leagueField}}) = ${formulaString(league)}`,
  })

  const players = records
    .map((r): PlayerRow | null => {
      const name = text(r.fields[FIELDS.name])
      if (!name) return null
      return {
        name,
        team: text(r.fields[FIELDS.team]),
        contractEnd: text(r.fields[FIELDS.contractEnd]),
        optionNumber: text(r.fields[FIELDS.optionNumber]),
        firstOptionEnd: text(r.fields[FIELDS.firstOptionEnd]),
        secondOptionEnd: text(r.fields[FIELDS.secondOptionEnd]),
      }
    })
    .filter((p): p is PlayerRow => p !== null)

  cache.set(league, { at: Date.now(), players })
  return players
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  const team = await getCallerTeam(req, 'compensation_overview')
  if (team instanceof Response) return team

  try {
    const league = await getTeamLeague(team.airtableRecId)
    if (!league) return json({ error: 'no_league' }, 404)

    return json({ league, players: await loadPlayers(league) })
  } catch (error) {
    console.error('league players failed', error)
    return json({ error: 'airtable_failed' }, 502)
  }
})
