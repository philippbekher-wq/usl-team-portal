import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'
import type { TeamSubmissionDetail, TeamSubmissionItem } from './dashboard-model.ts'

type Row = Record<string, unknown>
const text = (value: unknown) => typeof value === 'string' ? value : ''
const optionalText = (value: unknown) => typeof value === 'string' ? value : null
const list = (value: unknown): string[] => Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : []
const related = (value: unknown): Row => (Array.isArray(value) ? value[0] : value) as Row ?? {}

const ITEM_FIELDS = 'id,submission_code,season_year,received_at,reply_by,status,media_type,material_type_code,track,version,is_template,template_code,prior_submission_id,material:approvals_material_types(label)'
const BATCH_FIELDS = 'id,season_year,submitted_at,review:approvals_review_batches(status,updated_at)'

async function pages(fetcher: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: unknown }>): Promise<Row[]> {
  const rows: Row[] = []
  for (let from = 0; ; from += 500) {
    const { data, error } = await fetcher(from, from + 499)
    if (error) throw error
    rows.push(...(data ?? []) as Row[])
    if (!data || data.length < 500) return rows
  }
}
function item(row: Row, prior: { id: string; code: string } | null = null): TeamSubmissionItem {
  return {
    id: text(row.id), kind: 'submission', code: text(row.submission_code), status: text(row.status), seasonYear: Number(row.season_year),
    receivedAt: text(row.received_at), replyBy: optionalText(row.reply_by), mediaType: optionalText(row.media_type),
    materialType: text(related(row.material).label) || text(row.material_type_code).replaceAll('_', ' '), track: optionalText(row.track),
    version: Number(row.version), isTemplate: row.is_template === true, templateCode: optionalText(row.template_code), priorSubmission: prior,
  }
}
function batch(row: Row): TeamSubmissionItem {
  return {
    id: text(row.id), kind: 'year_end', code: `Year-end ${row.season_year}`, status: text(related(row.review).status) || 'received',
    seasonYear: Number(row.season_year), receivedAt: text(row.submitted_at), replyBy: null, mediaType: null, materialType: 'Year-end batch',
    track: null, version: 1, isTemplate: false, templateCode: null, priorSubmission: null,
  }
}

/** Every query is scoped to the organization resolved from the verified caller. */
export async function listTeamSubmissions(client: SupabaseClient, orgId: string) {
  const [submissions, batches] = await Promise.all([
    pages((from, to) => client.from('approvals_submissions').select(ITEM_FIELDS).eq('organization_id', orgId).order('received_at', { ascending: false }).order('id').range(from, to)),
    pages((from, to) => client.from('approvals_year_end_batches').select(BATCH_FIELDS).eq('organization_id', orgId).order('submitted_at', { ascending: false }).order('id').range(from, to)),
  ])
  const own = new Map(submissions.map(row => [text(row.id), { id: text(row.id), code: text(row.submission_code) }]))
  return [...submissions.map(row => item(row, own.get(text(row.prior_submission_id)) ?? null)), ...batches.map(batch)]
    .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt) || a.id.localeCompare(b.id))
}

export async function teamSubmissionDetail(client: SupabaseClient, orgId: string, id: string, kind: 'submission' | 'year_end'): Promise<TeamSubmissionDetail | null> {
  if (kind === 'year_end') {
    const { data, error } = await client.from('approvals_year_end_batches')
      .select(`${BATCH_FIELDS},submitted_by_email,folder_url,index_file_path,index_file_name`).eq('organization_id', orgId).eq('id', id).maybeSingle()
    if (error) throw error
    if (!data) return null
    const row = data as Row
    return {
      ...batch(row), submittedByEmail: text(row.submitted_by_email), feedback: null,
      decidedAt: related(row.review).status === 'reviewed' ? optionalText(related(row.review).updated_at) : null,
      players: [], sponsors: [], affiliates: [], folderUrl: optionalText(row.folder_url), usage: null, product: null,
      files: [{ id, name: text(row.index_file_name), storagePath: optionalText(row.index_file_path), externalUrl: null, mimeType: null, sizeBytes: null }],
    }
  }
  const { data, error } = await client.from('approvals_submissions')
    .select(`${ITEM_FIELDS},submitted_by_email,feedback_to_club,decided_at,already_used,platform_control,usage_channels,usage_other,first_use_date,run_through_date,video_length_seconds,player_timestamps,product_kind,product_type,estimated_quantity,licensee,distribution_date,distribution_event`)
    .eq('organization_id', orgId).eq('id', id).maybeSingle()
  if (error) throw error
  if (!data) return null
  const row = data as Row
  const [players, sponsors, affiliates, files, prior] = await Promise.all([
    client.from('approvals_submission_players').select('player_name_snapshot').eq('submission_id', id),
    client.from('approvals_submission_sponsors').select('sponsor:approvals_sponsors(name,organization_id)').eq('submission_id', id),
    client.from('approvals_submission_affiliates').select('affiliate:approvals_affiliates(name,status,created_by_org_id)').eq('submission_id', id),
    client.from('approvals_submission_files').select('id,file_name,storage_path,external_url,mime_type,size_bytes').eq('submission_id', id).order('created_at').order('id'),
    row.prior_submission_id ? client.from('approvals_submissions').select('id,submission_code').eq('organization_id', orgId).eq('id', row.prior_submission_id).maybeSingle() : Promise.resolve({ data: null, error: null }),
  ])
  for (const result of [players, sponsors, affiliates, files, prior]) if (result.error) throw result.error
  return {
    ...item(row, prior.data ? { id: text(prior.data.id), code: text(prior.data.submission_code) } : null),
    submittedByEmail: text(row.submitted_by_email), feedback: optionalText(row.feedback_to_club), decidedAt: optionalText(row.decided_at), folderUrl: null,
    players: (players.data ?? []).map(value => text(value.player_name_snapshot)),
    sponsors: (sponsors.data ?? []).map(value => related(value.sponsor)).filter(value => value.organization_id === orgId).map(value => text(value.name)),
    affiliates: (affiliates.data ?? []).map(value => related(value.affiliate)).filter(value => value.status === 'verified' || value.created_by_org_id === orgId).map(value => text(value.name)),
    files: (files.data ?? []).map(value => ({ id: text(value.id), name: text(value.file_name) || 'Share link', storagePath: optionalText(value.storage_path), externalUrl: optionalText(value.external_url), mimeType: optionalText(value.mime_type), sizeBytes: typeof value.size_bytes === 'number' ? value.size_bytes : null })),
    usage: { alreadyUsed: row.already_used === true, platforms: list(row.platform_control), channels: list(row.usage_channels), other: optionalText(row.usage_other), firstUseDate: optionalText(row.first_use_date), runThroughDate: optionalText(row.run_through_date), videoLengthSeconds: typeof row.video_length_seconds === 'number' ? row.video_length_seconds : null, playerTimestamps: optionalText(row.player_timestamps) },
    product: row.product_kind !== 'neither' ? { kind: text(row.product_kind), type: optionalText(row.product_type), quantity: typeof row.estimated_quantity === 'number' ? row.estimated_quantity : null, licensee: optionalText(row.licensee), distributionDate: optionalText(row.distribution_date), event: optionalText(row.distribution_event) } : null,
  }
}
