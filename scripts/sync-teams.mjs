// Invoke the same protected sync used by the once-per-minute Supabase job.
// Usage: node --env-file=.env.local scripts/sync-teams.mjs [--dry-run]
import { createClient, FunctionsHttpError } from '@supabase/supabase-js'

const { VITE_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, TEAMS_SYNC_WORKER_SECRET } = process.env
if (!VITE_SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY || !TEAMS_SYNC_WORKER_SECRET) throw new Error('Missing Supabase URL, service key or team-sync worker credential in .env.local')
const service = createClient(VITE_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } })
const { data, error } = await service.functions.invoke('teams-sync', { body: { dryRun: process.argv.includes('--dry-run') }, headers: { 'X-Teams-Sync-Secret': TEAMS_SYNC_WORKER_SECRET } })
if (error) {
  const details = error instanceof FunctionsHttpError ? await error.context.json().catch(() => null) : null
  throw new Error(`Teams sync failed: ${details?.error ?? error.message}`)
}
console.log(JSON.stringify(data, null, 2))
