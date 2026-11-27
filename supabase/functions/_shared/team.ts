import { createClient } from 'npm:@supabase/supabase-js@2'

import { first, getRecord, TABLES } from './airtable.ts'
import { json } from './http.ts'
import { getPortalAccess, type PortalAccess, type PortalFeature } from './portal-access.ts'

/**
 * Resolves the caller's team via their own JWT, so RLS guarantees a user can
 * only ever reach a team linked to them. Each login is meant to have one team
 * (enforced by the admin workflows); if a login is briefly linked to two, e.g.
 * mid-reattach, the most recently updated link wins. Returns a Response on failure.
 */
export async function getCallerTeam(req: Request, feature?: PortalFeature): Promise<{ airtableRecId: string; access: PortalAccess } | Response> {
  const authorization = req.headers.get('Authorization')
  if (!authorization) return json({ error: 'unauthorized' }, 401)

  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false },
  })

  // verify_jwt also accepts the public anon key, so require a real user.
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) return json({ error: 'unauthorized' }, 401)

  let access: PortalAccess
  try {
    access = await getPortalAccess(supabase, auth.user.id)
  } catch (error) {
    console.error('portal access lookup failed', error)
    return json({ error: 'access_lookup_failed' }, 500)
  }
  if (feature ? !access[feature] : !access.compensation_overview && !access.image_rights_approvals) {
    return json({ error: 'access_denied' }, 403)
  }

  const { data: teams, error } = await supabase
    .from('teams')
    .select('airtable_rec_id')
    .order('updated_at', { ascending: false })
    .limit(1)
  if (error) {
    console.error('teams lookup failed', error)
    return json({ error: 'team_lookup_failed' }, 500)
  }
  if (!teams.length) return json({ error: 'no_team' }, 404)
  return { airtableRecId: teams[0].airtable_rec_id, access }
}

const LEAGUE_TTL_MS = 5 * 60_000
const leagueCache = new Map<string, { at: number; league: string }>()

/** The team's current league name from Airtable (cached per isolate). */
export async function getTeamLeague(airtableRecId: string): Promise<string | undefined> {
  const cached = leagueCache.get(airtableRecId)
  if (cached && Date.now() - cached.at < LEAGUE_TTL_MS) return cached.league
  const record = await getRecord(TABLES.teams, airtableRecId, ['Current League Name'])
  const league = first<string>(record?.fields['Current League Name'])
  if (league) leagueCache.set(airtableRecId, { at: Date.now(), league })
  return league
}
