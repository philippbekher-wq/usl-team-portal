export type TeamMirrorRow = { airtable_rec_id: string; name: string }
export type TeamSnapshot = { teams: TeamMirrorRow[]; sourceRecords: number; skippedBlankNames: number }

export class TeamSyncError extends Error {
  constructor(code: string) { super(code) }
}

/** A complete snapshot is fetched before any database writes are permitted. */
export async function fetchTeamSnapshot(config: { token: string; baseId: string; tableId: string }, fetcher: typeof fetch = fetch): Promise<TeamSnapshot> {
  const teams: TeamMirrorRow[] = []
  const seenIds = new Set<string>()
  const seenOffsets = new Set<string>()
  const signal = AbortSignal.timeout(45_000)
  let offset: string | undefined
  let sourceRecords = 0, skippedBlankNames = 0
  do {
    const url = new URL(`https://api.airtable.com/v0/${encodeURIComponent(config.baseId)}/${encodeURIComponent(config.tableId)}`)
    url.searchParams.append('fields[]', 'Name')
    url.searchParams.set('pageSize', '100')
    if (offset) url.searchParams.set('offset', offset)
    let response: Response
    try { response = await fetcher(url, { headers: { Authorization: `Bearer ${config.token}` }, signal }) }
    catch { throw new TeamSyncError('airtable_unavailable') }
    if (!response.ok) throw new TeamSyncError(`airtable_http_${response.status}`)
    const page = await response.json().catch(() => null)
    if (!page || !Array.isArray(page.records) || (page.offset !== undefined && typeof page.offset !== 'string')) throw new TeamSyncError('invalid_airtable_page')
    for (const record of page.records) {
      if (!record || typeof record.id !== 'string' || !/^rec[A-Za-z0-9]{1,77}$/.test(record.id) || !record.fields || typeof record.fields !== 'object') throw new TeamSyncError('invalid_airtable_record')
      if (seenIds.has(record.id)) throw new TeamSyncError('duplicate_airtable_record')
      seenIds.add(record.id)
      sourceRecords++
      const name = record.fields.Name
      if (name !== undefined && typeof name !== 'string') throw new TeamSyncError('invalid_airtable_record')
      if (!name?.trim()) { skippedBlankNames++; continue }
      teams.push({ airtable_rec_id: record.id, name: name.trim() })
    }
    offset = page.offset
    if (offset) {
      if (seenOffsets.has(offset) || seenOffsets.size >= 100) throw new TeamSyncError('invalid_airtable_pagination')
      seenOffsets.add(offset)
    }
  } while (offset)
  return { teams, sourceRecords, skippedBlankNames }
}

export function planTeamSync(snapshot: TeamSnapshot, current: TeamMirrorRow[]) {
  const names = new Map(current.map(row => [row.airtable_rec_id, row.name]))
  const created = snapshot.teams.filter(row => !names.has(row.airtable_rec_id)).length
  const updated = snapshot.teams.filter(row => names.has(row.airtable_rec_id) && names.get(row.airtable_rec_id) !== row.name).length
  return { sourceRecords: snapshot.sourceRecords, created, updated, unchanged: snapshot.teams.length - created - updated, skippedBlankNames: snapshot.skippedBlankNames }
}

export async function sameSyncSecret(provided: string | null, expected: string | undefined) {
  if (!provided || !expected) return false
  const encoder = new TextEncoder()
  const [a, b] = await Promise.all([provided, expected].map(value => crypto.subtle.digest('SHA-256', encoder.encode(value))))
  const left = new Uint8Array(a), right = new Uint8Array(b)
  let difference = 0
  for (let i = 0; i < left.length; i++) difference |= left[i] ^ right[i]
  return difference === 0
}
