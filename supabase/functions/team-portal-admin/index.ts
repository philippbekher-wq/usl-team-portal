import { createClient } from 'npm:@supabase/supabase-js@2'
import { corsHeaders, json } from '../_shared/http.ts'
import { getPortalAccess } from '../_shared/portal-access.ts'
import { parseAdminInput } from '../_shared/portal-admin-rules.ts'
import { handleLeagueAdmin } from '../_shared/league-admin.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'not_found' }, 404)
  const authorization = req.headers.get('Authorization')
  if (!authorization) return json({ error: 'unauthorized' }, 401)
  const auth = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: authorization } }, auth: { persistSession: false },
  })
  const { data: identity } = await auth.auth.getUser()
  if (!identity.user) return json({ error: 'unauthorized' }, 401)
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  let createdUserId: string | undefined
  try {
    const actor = await getPortalAccess(admin, identity.user.id)
    if (!actor.admin) return json({ error: 'not_admin' }, 403)
    const body = await req.json().catch(() => null)
    if (!body || typeof body !== 'object' || Array.isArray(body)) return json({ error: 'bad_request' }, 400)
    const leagueResponse = await handleLeagueAdmin(admin, identity.user.id, body)
    if (leagueResponse) return leagueResponse
    if (body.action === 'teams' || body.action === 'list-users') {
      if (Object.keys(body).some(key => key !== 'action')) return json({ error: 'bad_request' }, 400)
      const teams = body.action === 'teams'
      const records: unknown[] = []
      for (let start = 0; ; start += 500) {
        const { data, error } = await admin.from(teams ? 'teams' : 'team_portal_users')
          .select(teams ? 'id,name' : 'user_id,email,team_id,compensation_overview,image_rights_approvals,admin,updated_at')
          .order(teams ? 'name' : 'email', { nullsFirst: false }).range(start, start + 499)
        if (error) throw error
        records.push(...(data ?? []))
        if (!data || data.length < 500) break
      }
      return json(teams ? { teams: records } : { users: records })
    }
    const input = parseAdminInput(body)
    if (!input) return json({ error: 'bad_request' }, 400)
    if (input.action === 'delete-user') {
      const { data: target, error: lookupError } = await admin.from('team_portal_users')
        .select('user_id,email,team_id,compensation_overview,image_rights_approvals,admin').eq('user_id', input.user_id).maybeSingle()
      if (lookupError) throw lookupError
      if (!target) return json({ error: 'user_not_found' }, 404)
      // Hard-delete Auth first. The existing ON DELETE CASCADE removes the
      // portal row in the same database transaction. Failed deletion keeps both.
      const { error: deleteError } = await admin.auth.admin.deleteUser(target.user_id, false)
      if (deleteError) {
        console.error('portal user deletion failed', deleteError.code)
        return json({ error: deleteError.status === 404 ? 'user_not_found' : 'user_deletion_failed' }, deleteError.status === 404 ? 404 : 500)
      }
      const { error: auditError } = await admin.from('team_portal_admin_audit').insert({
        actor_id: identity.user.id === target.user_id ? null : identity.user.id,
        subject_id: target.user_id,
        previous_access: target,
        saved_access: { deleted: true, deleted_by: identity.user.id },
      })
      // The account is already deleted. Audit outages must not turn a successful
      // deletion into a misleading failure/retry in the portal.
      if (auditError) console.error('portal user deletion audit failed', auditError.code)
      return json({ user_id: target.user_id })
    }
    if (input.team_id) {
      const { data: team, error } = await admin.from('teams').select('id').eq('id', input.team_id).maybeSingle()
      if (error) throw error
      if (!team) return json({ error: 'invalid_team' }, 400)
    }
    let userId: string
    if (input.action === 'create-user') {
      // Accounts use the existing email-code sign-in. Creating one does not send
      // an invitation, password or sign-in code automatically.
      const { data, error } = await admin.auth.admin.createUser({ email: input.email, email_confirm: true })
      if (error) {
        if (error.code === 'email_exists' || error.code === 'user_already_exists') return json({ error: 'user_exists' }, 409)
        console.error('portal user creation failed', error.code)
        return json({ error: 'user_creation_failed' }, error.status === 429 ? 429 : 400)
      }
      if (!data.user) throw new Error('Auth did not return the created account')
      userId = createdUserId = data.user.id
    } else userId = input.user_id
    const { data, error } = await admin.rpc('team_portal_admin_save_user', {
      p_actor: identity.user.id, p_user: userId, p_team: input.team_id,
      p_compensation: input.compensation_overview, p_approvals: input.image_rights_approvals,
    })
    if (error) throw error
    return json({ user: data }, input.action === 'create-user' ? 201 : 200)
  } catch (error) {
    if (createdUserId) {
      const cleanup = await admin.auth.admin.deleteUser(createdUserId)
      if (cleanup.error) console.error('disabled portal account cleanup failed', createdUserId, cleanup.error.code)
    }
    const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : ''
    if (code === '42501') return json({ error: 'not_admin' }, 403)
    if (code === 'P0002') return json({ error: 'user_not_found' }, 404)
    if (code === '22023' || code === '23503') return json({ error: 'invalid_team' }, 400)
    console.error('portal administration failed', code || 'unknown')
    return json({ error: 'server_error' }, 500)
  }
})
