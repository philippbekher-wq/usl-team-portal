import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'

export type PortalFeature = 'compensation_overview' | 'image_rights_approvals'
export type PortalAccess = Record<PortalFeature, boolean> & { admin: boolean; team_id: string | null }

/** Read current administrator-managed permissions, never JWT/user metadata. */
export async function getPortalAccess(client: SupabaseClient, userId: string): Promise<PortalAccess> {
  const { data, error } = await client.from('team_portal_users')
    .select('compensation_overview,image_rights_approvals,admin,team_id').eq('user_id', userId).maybeSingle()
  if (error) throw error
  return {
    compensation_overview: data?.compensation_overview === true,
    image_rights_approvals: data?.image_rights_approvals === true,
    admin: data?.admin === true,
    team_id: data?.team_id ?? null,
  }
}
