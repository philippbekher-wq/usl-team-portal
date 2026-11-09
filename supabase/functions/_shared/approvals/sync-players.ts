// Refreshes the approvals_players mirror from Airtable. Only names and team links
// are requested; the Players table also holds payroll and personal fields that
// must never be fetched.

import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'

import { first, listRecords, TABLES, VIEWS } from '../airtable.ts'

const FIELDS = {
  name: 'Full Name',
  team: 'Current Team',
  teamName: 'Current Team Name',
} as const

const BATCH_SIZE = 500

/**
 * A fetch this much smaller than the active roster is more likely an Airtable or
 * view problem than a real change, so nobody gets deactivated on the strength of it.
 */
const MIN_FETCH_RATIO = 0.5

export async function syncPlayers(admin: SupabaseClient) {
  const startedAt = new Date().toISOString()

  const records = await listRecords(TABLES.players, {
    view: VIEWS.playersForDashboards,
    fields: Object.values(FIELDS),
  })

  const rows = records.flatMap((record) => {
    const name = first<string>(record.fields[FIELDS.name])?.trim()
    if (!name) return []
    const teams = record.fields[FIELDS.team]
    const teamNames = record.fields[FIELDS.teamName]
    return [{
      airtable_rec_id: record.id,
      full_name: name,
      team_name: Array.isArray(teamNames) && teamNames.length ? teamNames.join(', ') : null,
      team_airtable_rec_ids: Array.isArray(teams) ? (teams as string[]) : [],
      is_active: true,
      synced_at: startedAt,
    }]
  })

  for (let i = 0; i < rows.length; i += BATCH_SIZE) {
    const { error } = await admin
      .from('approvals_players')
      .upsert(rows.slice(i, i + BATCH_SIZE), { onConflict: 'airtable_rec_id' })
    if (error) throw error
  }

  // Everyone not seen in this fetch has left the view: deactivate, never delete.
  const { count, error: countError } = await admin
    .from('approvals_players')
    .select('id', { count: 'exact', head: true })
    .eq('is_active', true)
  if (countError) throw countError

  let deactivated = 0
  if (rows.length >= (count ?? 0) * MIN_FETCH_RATIO) {
    const { data, error } = await admin
      .from('approvals_players')
      .update({ is_active: false })
      .eq('is_active', true)
      .lt('synced_at', startedAt)
      .select('id')
    if (error) throw error
    deactivated = data.length
  } else {
    console.warn(`player sync: fetched ${rows.length} of ${count} active; skipping deactivation`)
  }

  const { error: stateError } = await admin
    .from('approvals_sync_state')
    .update({ synced_at: new Date().toISOString(), lease_until: null })
    .eq('key', 'players')
  if (stateError) throw stateError

  return { fetched: rows.length, deactivated }
}

export async function releasePlayerSyncLease(admin: SupabaseClient) {
  await admin.from('approvals_sync_state').update({ lease_until: null }).eq('key', 'players')
}
