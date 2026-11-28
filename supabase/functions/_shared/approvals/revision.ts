import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { revisionInput, type TeamRevision } from './revision-model.ts'

type Row = Record<string, unknown>
const related = (value: unknown): Row => (Array.isArray(value) ? value[0] : value) as Row ?? {}
const text = (value: unknown) => typeof value === 'string' ? value : ''

export async function teamRevision(client: SupabaseClient, orgId: string, teamRec: string, id: string): Promise<TeamRevision | null> {
  const { data: row, error } = await client.from('approvals_submissions')
    .select('id,submission_code,status,version,feedback_to_club,media_type,video_length_seconds,player_timestamps,product_kind,product_type,estimated_quantity,licensee,distribution_date,distribution_event,platform_control,usage_channels,usage_other,first_use_date,run_through_date,is_template,already_used,material_type_code,material:approvals_material_types(is_active)')
    .eq('id', id).eq('organization_id', orgId).maybeSingle()
  if (error) throw error
  if (!row) return null
  const [players, sponsors, affiliates, files] = await Promise.all([
    client.from('approvals_submission_players').select('player_name_snapshot,player:approvals_players(id,is_active,team_airtable_rec_ids)').eq('submission_id', id),
    client.from('approvals_submission_sponsors').select('sponsor:approvals_sponsors(id,organization_id)').eq('submission_id', id),
    client.from('approvals_submission_affiliates').select('affiliate:approvals_affiliates(id,status,created_by_org_id)').eq('submission_id', id),
    client.from('approvals_submission_files').select('id,file_name').eq('submission_id', id).order('created_at').order('id'),
  ])
  for (const result of [players, sponsors, affiliates, files]) if (result.error) throw result.error
  const activePlayers = (players.data ?? []).filter(value => {
    const player = related(value.player)
    return player.is_active === true && Array.isArray(player.team_airtable_rec_ids) && player.team_airtable_rec_ids.includes(teamRec)
  })
  const allowedSponsors = (sponsors.data ?? []).map(value => related(value.sponsor)).filter(value => value.organization_id === orgId)
  const allowedAffiliates = (affiliates.data ?? []).map(value => related(value.affiliate)).filter(value => value.status === 'verified' || value.created_by_org_id === orgId)
  const materialActive = related(row.material).is_active === true
  const warnings: string[] = []
  if (activePlayers.length !== (players.data ?? []).length) warnings.push('Some previously selected players are no longer on your active roster. Select the players shown in the revised artwork.')
  if (!materialActive) warnings.push('The previous material type is no longer available. Choose a current material type.')
  if (allowedSponsors.length !== (sponsors.data ?? []).length || allowedAffiliates.length !== (affiliates.data ?? []).length) warnings.push('Some previous sponsor or affiliate choices are no longer available. Review these selections.')
  return {
    id: row.id, code: row.submission_code, status: row.status, version: row.version,
    feedback: typeof row.feedback_to_club === 'string' ? row.feedback_to_club : null, warnings,
    input: revisionInput(row, { players: activePlayers.map(value => text(related(value.player).id)), sponsors: allowedSponsors.map(value => text(value.id)), affiliates: allowedAffiliates.map(value => text(value.id)), materialActive }),
    previousFiles: (files.data ?? []).map(value => ({ id: value.id, name: value.file_name || 'Share link' })),
  }
}
