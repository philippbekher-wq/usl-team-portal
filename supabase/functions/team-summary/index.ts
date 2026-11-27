// Returns the signed-in user's team summary from Airtable. Only the fields the
// portal displays are requested; the Teams table holds far more (payroll
// contacts etc.) that must never reach the browser.

import { first, getRecord, TABLES } from '../_shared/airtable.ts'
import { corsHeaders, json } from '../_shared/http.ts'
import { getCallerTeam } from '../_shared/team.ts'

const FIELDS = {
  name: 'Name',
  league: 'Current League Name',
  averageBaseCompensation: 'Average Base Compensation',
  averageSalary: 'Average Salary',
  logo: 'Logo',
} as const

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  const team = await getCallerTeam(req, undefined, true)
  if (team instanceof Response) return team

  try {
    const canViewCompensation = team.canViewCompensation
    const requestedFields = canViewCompensation
      ? Object.values(FIELDS)
      : [FIELDS.name, FIELDS.league, FIELDS.logo]
    const record = await getRecord(TABLES.teams, team.airtableRecId, requestedFields)
    if (!record) return json({ error: 'airtable_record_missing' }, 404)
    const fields = record.fields

    // Rollups over zero players come back as {specialValue: "NaN"}; treat as missing.
    const amount = (value: unknown) =>
      typeof value === 'number' && Number.isFinite(value) ? value : null

    return json({
      name: fields[FIELDS.name] ?? null,
      league: first(fields[FIELDS.league]) ?? null,
      averageBaseCompensation: canViewCompensation ? amount(fields[FIELDS.averageBaseCompensation]) : null,
      averageSalary: canViewCompensation ? amount(fields[FIELDS.averageSalary]) : null,
      // Signed Airtable URL; expires after a few hours, so it's fetched per load.
      logoUrl: first<{ url: string }>(fields[FIELDS.logo])?.url ?? null,
    })
  } catch (error) {
    console.error('airtable request failed', error)
    return json({ error: 'airtable_failed' }, 502)
  }
})
