import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'

export type PortalFeature = 'compensation_overview' | 'image_rights_approvals'
export type PortalAccess = Record<PortalFeature, boolean>

/** Read current administrator-managed permissions, never JWT/user metadata. */
export async function getPortalAccess(client: SupabaseClient, userId: string): Promise<PortalAccess> {
  const { data, error } = await client.from('team_portal_access')
    .select('compensation_overview,image_rights_approvals').eq('user_id', userId).maybeSingle()
  if (error) throw error
  return {
    compensation_overview: data?.compensation_overview === true,
    image_rights_approvals: data?.image_rights_approvals === true,
  }
}
