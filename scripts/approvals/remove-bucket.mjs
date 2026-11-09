// Rollback helper: empties and deletes the private "approvals" bucket through the
// Storage API, because a trigger blocks deleting from Storage tables with SQL.
// This permanently deletes every uploaded file, so it needs --confirm.
//
// Usage: node --env-file=.env.local scripts/approvals/remove-bucket.mjs --confirm
import { createClient } from '@supabase/supabase-js'

const { VITE_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env
if (!VITE_SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  throw new Error('Missing VITE_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local')
}
if (!process.argv.includes('--confirm')) {
  console.log('This permanently deletes every file in the approvals bucket. Re-run with --confirm.')
  process.exit(1)
}

const db = createClient(VITE_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })

const { error: emptyError } = await db.storage.emptyBucket('approvals')
if (emptyError && emptyError.status !== 404 && emptyError.statusCode !== '404') throw emptyError

const { error: deleteError } = await db.storage.deleteBucket('approvals')
if (deleteError && deleteError.status !== 404 && deleteError.statusCode !== '404') throw deleteError

console.log('Bucket "approvals" is gone.')
