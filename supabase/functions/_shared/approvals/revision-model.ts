import { normalizeSubmission, type SubmissionInput } from './rules.ts'

export type TeamRevision = {
  id: string; code: string; status: string; version: number; feedback: string | null
  input: SubmissionInput; warnings: string[]; previousFiles: { id: string; name: string }[]
}

/** Copy editable answers only. New artwork and server-owned decision fields
 * never carry over into a new version. All reference IDs are filtered upstream. */
export function revisionInput(row: Record<string, unknown>, references: { players: string[]; sponsors: string[]; affiliates: string[]; materialActive: boolean }): SubmissionInput {
  const seconds = typeof row.video_length_seconds === 'number' ? row.video_length_seconds : null
  return normalizeSubmission({
    mediaType: row.media_type,
    videoLength: seconds === null ? '' : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`,
    playerTimestamps: row.player_timestamps,
    productKind: row.product_kind, productType: row.product_type, estimatedQuantity: row.estimated_quantity == null ? '' : String(row.estimated_quantity),
    licensee: row.licensee, distributionDate: row.distribution_date, distributionEvent: row.distribution_event,
    platformControl: row.platform_control, usageChannels: row.usage_channels, usageOther: row.usage_other,
    firstUseDate: row.first_use_date, runThroughDate: row.run_through_date,
    isTemplate: row.is_template, alreadyUsed: row.already_used,
    materialTypeCode: references.materialActive ? row.material_type_code : '',
    sponsorIds: references.sponsors, affiliateIds: references.affiliates, playerIds: references.players,
    revisionOf: row.submission_code, stagedFiles: [], links: [], newSponsorNames: [], newAffiliateNames: [],
  })
}
