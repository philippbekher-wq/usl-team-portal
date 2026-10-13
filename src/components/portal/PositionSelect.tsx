import { useMemo, useState } from 'react'
import { Check, ChevronsUpDown, Minus, X } from 'lucide-react'

import { Button } from '@/components/ui/button'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from '@/components/ui/command'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import type { Position } from '@/lib/queries'
import { cn } from '@/lib/utils'

type PositionSelectProps = {
  positions: Position[]
  /** League player count per position, shown next to each option. */
  totals: Record<string, number>
  value: string[]
  onChange: (value: string[]) => void
  disabled?: boolean
}

type CheckState = 'checked' | 'indeterminate' | 'unchecked'

/** "Centre-Back (CB)" -> "CB" */
const acronym = (name: string) => name.match(/\(([^)]+)\)\s*$/)?.[1] ?? name

/** "Defender" -> "Defenders" */
const plural = (category: string) =>
  category === 'Other' || category.endsWith('s') ? category : `${category}s`

function CheckBox({ state }: { state: CheckState }) {
  return (
    <span
      className={cn(
        'flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-smooth',
        state === 'unchecked'
          ? 'border-input'
          : 'border-primary bg-primary text-primary-foreground',
      )}
    >
      {state === 'checked' && <Check className="h-3 w-3" />}
      {state === 'indeterminate' && <Minus className="h-3 w-3" />}
    </span>
  )
}

export function PositionSelect({ positions, totals, value, onChange, disabled }: PositionSelectProps) {
  const [open, setOpen] = useState(false)
  const selected = new Set(value)

  const groups = useMemo(() => {
    const map = new Map<string, Position[]>()
    for (const p of positions) {
      const key = p.category ?? 'Other'
      map.set(key, [...(map.get(key) ?? []), p])
    }
    return [...map].map(([category, items]) => ({
      category,
      names: items.map((p) => p.name),
      total: items.reduce((sum, p) => sum + (totals[p.name] ?? 0), 0),
    }))
  }, [positions, totals])

  const toggle = (name: string) =>
    onChange(selected.has(name) ? value.filter((v) => v !== name) : [...value, name])

  const groupState = (names: string[]): CheckState => {
    const count = names.filter((n) => selected.has(n)).length
    return count === 0 ? 'unchecked' : count === names.length ? 'checked' : 'indeterminate'
  }

  // A fully selected category is cleared; otherwise all of its positions are selected.
  const toggleGroup = (names: string[]) => {
    if (groupState(names) === 'checked') {
      const drop = new Set(names)
      onChange(value.filter((v) => !drop.has(v)))
    } else {
      onChange([...value, ...names.filter((n) => !selected.has(n))])
    }
  }

  // Name whole categories ("Defenders"), then any single positions by acronym.
  const summary = useMemo(() => {
    if (value.length === 0) return 'All positions'
    const covered = new Set<string>()
    const parts: string[] = []
    for (const g of groups) {
      if (g.names.length > 1 && g.names.every((n) => value.includes(n))) {
        parts.push(plural(g.category))
        g.names.forEach((n) => covered.add(n))
      }
    }
    parts.push(...value.filter((v) => !covered.has(v)).map(acronym))
    return parts.length <= 3 ? parts.join(', ') : `${value.length} positions`
  }, [groups, value])

  return (
    <div className="flex items-center gap-1">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            variant="outline"
            role="combobox"
            aria-expanded={open}
            aria-label="Filter by position"
            disabled={disabled}
            className="h-9 min-w-52 justify-between font-medium"
          >
            <span className="flex items-center gap-2">
              <span className="text-muted-foreground">Positions:</span>
              {summary}
            </span>
            <ChevronsUpDown className="text-muted-foreground" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-72">
          <Command>
            <CommandInput placeholder="Search positions…" />
            <CommandList>
              <CommandEmpty>No positions found.</CommandEmpty>
              {groups.map((g, i) => (
                <CommandGroup key={g.category} className={cn(i > 0 && 'border-t')}>
                  <CommandItem
                    value={`category:${g.category}`}
                    keywords={[g.category, plural(g.category), ...g.names]}
                    onSelect={() => toggleGroup(g.names)}
                    aria-label={`All ${plural(g.category)}`}
                    className="font-semibold"
                  >
                    <CheckBox state={groupState(g.names)} />
                    <span className="flex-1">{plural(g.category)}</span>
                    <span className="text-xs font-normal tabular-nums text-muted-foreground">
                      {g.total}
                    </span>
                  </CommandItem>
                  {g.names.map((name) => (
                    <CommandItem
                      key={name}
                      value={name}
                      onSelect={() => toggle(name)}
                      className="pl-8"
                    >
                      <CheckBox state={selected.has(name) ? 'checked' : 'unchecked'} />
                      <span className="flex-1">{name}</span>
                      <span className="text-xs tabular-nums text-muted-foreground">
                        {totals[name] ?? 0}
                      </span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              ))}
            </CommandList>
            {value.length > 0 && (
              <>
                <CommandSeparator />
                <div className="p-1">
                  <Button variant="ghost" size="sm" className="w-full" onClick={() => onChange([])}>
                    Clear selection
                  </Button>
                </div>
              </>
            )}
          </Command>
        </PopoverContent>
      </Popover>

      {value.length > 0 && (
        <Button variant="ghost" size="sm" onClick={() => onChange([])}>
          <X />
          Clear
        </Button>
      )}
    </div>
  )
}
