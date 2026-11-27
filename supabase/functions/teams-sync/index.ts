import { createClient } from 'npm:@supabase/supabase-js@2.117.2'
import { corsHeaders, json } from '../_shared/http.ts'
import { fetchTeamSnapshot, planTeamSync, sameSyncSecret, TeamSyncError, type TeamMirrorRow } from '../_shared/teams-sync.ts'

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'not_found' }, 404)
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  const bearer = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '') ?? null
  const authorized = await sameSyncSecret(bearer, serviceKey) || await sameSyncSecret(req.headers.get('X-Teams-Sync-Secret'), Deno.env.get('TEAMS_SYNC_WORKER_SECRET'))
  if (!authorized) return json({ error: 'unauthorized' }, 401)
  const body = await req.json().catch(() => null)
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some(key => key !== 'dryRun') || (body.dryRun !== undefined && typeof body.dryRun !== 'boolean')) return json({ error: 'bad_request' }, 400)
  const client = createClient(Deno.env.get('SUPABASE_URL')!, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
  let runId: string | null = null
  try {
    const token = Deno.env.get('AIRTABLE_TOKEN'), baseId = Deno.env.get('AIRTABLE_BASE_ID'), tableId = Deno.env.get('AIRTABLE_TEAMS_TABLE')
    if (!token || !baseId || !tableId) throw new TeamSyncError('airtable_not_configured')
    if (!body.dryRun) {
      const claim = await client.rpc('teams_sync_claim')
      if (claim.error) throw new TeamSyncError('sync_claim_failed')
      if (!claim.data) return json({ status: 'already_running' }, 202)
      runId = claim.data
    }
    const snapshot = await fetchTeamSnapshot({ token, baseId, tableId })
    if (body.dryRun) {
      const current: TeamMirrorRow[] = []
      for (let start = 0; ; start += 500) {
        const { data, error } = await client.from('teams').select('airtable_rec_id,name').order('id').range(start, start + 499)
        if (error) throw new TeamSyncError('team_lookup_failed')
        current.push(...(data ?? []))
        if (!data || data.length < 500) break
      }
      return json({ status: 'dry_run', ...planTeamSync(snapshot, current) })
    }
    const saved = await client.rpc('teams_sync_apply', { p_run: runId, p_rows: snapshot.teams, p_source_count: snapshot.sourceRecords, p_skipped: snapshot.skippedBlankNames })
    if (saved.error) throw new TeamSyncError(saved.error.code === '40001' ? 'sync_lease_lost' : 'sync_apply_failed')
    return json({ status: 'synced', ...saved.data })
  } catch (error) {
    const code = error instanceof TeamSyncError ? error.message : 'sync_failed'
    console.error('teams sync failed', code)
    if (runId) {
      const result = await client.rpc('teams_sync_fail', { p_run: runId, p_error: code })
      if (result.error) console.error('teams sync failure state could not be saved')
    }
    return json({ error: code }, 502)
  }
})
