import { useMemo, useRef, useState } from 'react'
import { AlertTriangle, ChevronLeft, ChevronRight, Search } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { FunctionError, useLeaguePlayers } from '@/lib/queries'
import { cn } from '@/lib/utils'

const PAGE_SIZE = 25

/** Lowercase, strip accents and collapse whitespace so "andres" matches "Andrés". */
const normalize = (value: string) =>
  value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim()

/** Page numbers with ellipses, e.g. [1, '…', 4, 5, 6, '…', 23]. */
function pageItems(page: number, pageCount: number): (number | '…')[] {
  if (pageCount <= 7) return Array.from({ length: pageCount }, (_, i) => i + 1)
  const items: (number | '…')[] = [1]
  const start = Math.max(2, page - 1)
  const end = Math.min(pageCount - 1, page + 1)
  if (start > 2) items.push('…')
  for (let i = start; i <= end; i++) items.push(i)
  if (end < pageCount - 1) items.push('…')
  items.push(pageCount)
  return items
}

function TextCell({ value }: { value: string | null }) {
  if (!value) return <span className="text-muted-foreground/70">—</span>
  return <>{value}</>
}

type PlayersTableProps = {
  teamName: string
}

export function PlayersTable({ teamName }: PlayersTableProps) {
  const players = useLeaguePlayers()
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const scrollRef = useRef<HTMLTableElement>(null)

  const matches = useMemo(() => {
    const all = players.data ?? []
    const q = normalize(query)
    if (!q) return all
    return all.filter((p) => normalize(p.name).includes(q))
  }, [players.data, query])

  const pageCount = Math.max(Math.ceil(matches.length / PAGE_SIZE), 1)
  const currentPage = Math.min(page, pageCount)
  const rows = matches.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)
  const from = matches.length ? (currentPage - 1) * PAGE_SIZE + 1 : 0
  const to = Math.min(currentPage * PAGE_SIZE, matches.length)

  const goTo = (next: number) => {
    setPage(next)
    scrollRef.current?.parentElement?.scrollTo({ top: 0 })
  }

  return (
    <Card className="overflow-hidden">
      <CardHeader className="flex-col items-stretch justify-between gap-4 space-y-0 pb-4 lg:flex-row lg:items-end">
        <div className="space-y-1">
          <CardTitle>League Players</CardTitle>
          <CardDescription>
            Contract and option terms across the league
            {players.data && (
              <>
                {' · '}
                <span className="tabular-nums">
                  {query ? `${matches.length} of ${players.data.length}` : players.data.length}
                </span>{' '}
                players
              </>
            )}
          </CardDescription>
        </div>
        <div className="relative w-full lg:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setPage(1)
            }}
            placeholder="Search by name…"
            className="pl-9"
            aria-label="Search players by name"
            disabled={!players.data}
          />
        </div>
      </CardHeader>

      <Table ref={scrollRef} containerClassName="max-h-[600px] border-t">
        <TableHeader variant="sticky">
          <TableRow className="hover:!bg-transparent">
            <TableHead className="pl-6">Name</TableHead>
            <TableHead>Team</TableHead>
            <TableHead>Contract End</TableHead>
            <TableHead className="text-center">Option</TableHead>
            <TableHead>1st Option End</TableHead>
            <TableHead className="pr-6">2nd Option End</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody variant="striped" className="tabular-nums">
          {players.isPending &&
            Array.from({ length: 8 }, (_, i) => (
              <TableRow key={i} className="hover:!bg-transparent">
                {[36, 44, 24, 8, 24, 24].map((w, j) => (
                  <TableCell key={j} className={cn(j === 0 && 'pl-6', j === 5 && 'pr-6')}>
                    <Skeleton className={cn('h-4', j === 3 && 'mx-auto')} style={{ width: `${w * 4}px` }} />
                  </TableCell>
                ))}
              </TableRow>
            ))}

          {players.error instanceof FunctionError && players.error.code === 'no_league' && (
            <TableRow className="hover:!bg-transparent">
              <TableCell colSpan={6} className="py-12 text-center text-muted-foreground">
                This team has no league set in Airtable yet.
              </TableCell>
            </TableRow>
          )}

          {players.isError && !(players.error instanceof FunctionError && players.error.code === 'no_league') && (
            <TableRow className="hover:!bg-transparent">
              <TableCell colSpan={6} className="py-12 text-center text-muted-foreground">
                <span className="inline-flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-destructive" />
                  Couldn&apos;t load players.
                </span>
                <Button variant="outline" size="sm" className="ml-3" onClick={() => players.refetch()}>
                  Try again
                </Button>
              </TableCell>
            </TableRow>
          )}

          {rows.map((p, i) => {
            const isOwnTeam = p.team === teamName
            return (
              <TableRow key={`${currentPage}-${i}-${p.name}`}>
                <TableCell className="whitespace-nowrap pl-6 font-medium">{p.name}</TableCell>
                <TableCell className="min-w-[200px] text-muted-foreground">
                  <span className={cn(isOwnTeam && 'font-medium text-foreground')}>
                    <TextCell value={p.team} />
                  </span>
                  {isOwnTeam && (
                    <Badge variant="accent" className="ml-2 px-1.5 py-0 text-[10px] uppercase">
                      Your club
                    </Badge>
                  )}
                </TableCell>
                <TableCell className="whitespace-nowrap">
                  <TextCell value={p.contractEnd} />
                </TableCell>
                <TableCell className="text-center">
                  {p.optionNumber ? (
                    <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-md bg-secondary px-1.5 text-xs font-semibold text-secondary-foreground">
                      {p.optionNumber}
                    </span>
                  ) : (
                    <TextCell value={null} />
                  )}
                </TableCell>
                <TableCell className="whitespace-nowrap">
                  <TextCell value={p.firstOptionEnd} />
                </TableCell>
                <TableCell className="whitespace-nowrap pr-6">
                  <TextCell value={p.secondOptionEnd} />
                </TableCell>
              </TableRow>
            )
          })}

          {players.data && matches.length === 0 && (
            <TableRow className="hover:!bg-transparent">
              <TableCell colSpan={6} className="py-12 text-center text-muted-foreground">
                No players match “{query}”.
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>

      {players.data && matches.length > 0 && (
        <nav
          aria-label="Pagination"
          className="flex items-center justify-between gap-4 border-t px-6 py-3 text-sm"
        >
          <p className="tabular-nums text-muted-foreground">
            Showing <span className="font-medium text-foreground">{from}–{to}</span> of{' '}
            <span className="font-medium text-foreground">{matches.length}</span>
          </p>
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => goTo(currentPage - 1)}
              disabled={currentPage === 1}
              aria-label="Previous page"
            >
              <ChevronLeft />
              Prev
            </Button>
            {pageItems(currentPage, pageCount).map((item, i) =>
              item === '…' ? (
                <span key={`gap-${i}`} className="w-8 text-center text-muted-foreground">
                  …
                </span>
              ) : (
                <Button
                  key={item}
                  variant={item === currentPage ? 'default' : 'ghost'}
                  size="sm"
                  className="w-8 px-0 tabular-nums"
                  onClick={() => goTo(item)}
                  aria-current={item === currentPage ? 'page' : undefined}
                >
                  {item}
                </Button>
              ),
            )}
            <Button
              variant="ghost"
              size="sm"
              onClick={() => goTo(currentPage + 1)}
              disabled={currentPage === pageCount}
              aria-label="Next page"
            >
              Next
              <ChevronRight />
            </Button>
          </div>
        </nav>
      )}
    </Card>
  )
}
