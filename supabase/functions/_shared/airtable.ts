// Minimal Airtable REST helpers. Always pass explicit fields[]: the base holds
// sensitive data (payroll, personal details) that must never be fetched.

const TOKEN = Deno.env.get('AIRTABLE_TOKEN')!
export const BASE_ID = Deno.env.get('AIRTABLE_BASE_ID')!

export const TABLES = {
  teams: Deno.env.get('AIRTABLE_TEAMS_TABLE') ?? 'tblxtS2ioQsKvjcZ3',
  players: 'tblMH2GFRVov7xyVE',
  positions: 'tblreYYrU0iOZPxv6',
} as const

export const VIEWS = {
  playersForDashboards: 'viwQ9E4Bwwhd5ssQK',
} as const

export type AirtableRecord = { id: string; fields: Record<string, unknown> }

type ListOptions = {
  fields: string[]
  filterByFormula?: string
  view?: string
  maxRecords?: number
}

/** Lists records, following pagination. */
export async function listRecords(table: string, opts: ListOptions): Promise<AirtableRecord[]> {
  const records: AirtableRecord[] = []
  let offset: string | undefined
  do {
    const url = new URL(`https://api.airtable.com/v0/${BASE_ID}/${table}`)
    for (const field of opts.fields) url.searchParams.append('fields[]', field)
    if (opts.filterByFormula) url.searchParams.set('filterByFormula', opts.filterByFormula)
    if (opts.view) url.searchParams.set('view', opts.view)
    if (opts.maxRecords) url.searchParams.set('maxRecords', String(opts.maxRecords))
    url.searchParams.set('pageSize', '100')
    if (offset) url.searchParams.set('offset', offset)

    const res = await fetch(url, { headers: { Authorization: `Bearer ${TOKEN}` } })
    if (!res.ok) throw new Error(`Airtable ${res.status}: ${await res.text()}`)
    const page = await res.json()
    records.push(...page.records)
    offset = page.offset
  } while (offset)
  return records
}

/** Fetches one record by id, restricted to the given fields. */
export async function getRecord(table: string, recordId: string, fields: string[]) {
  const [record] = await listRecords(table, {
    fields,
    filterByFormula: `RECORD_ID() = ${formulaString(recordId)}`,
    maxRecords: 1,
  })
  return record ?? null
}

/** Quotes a value for use inside an Airtable formula. */
export function formulaString(value: string) {
  return `"${value.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`
}

/** Lookup fields come back as arrays; take the first value. */
export function first<T = unknown>(value: unknown): T | undefined {
  return (Array.isArray(value) ? value[0] : value) as T | undefined
}
