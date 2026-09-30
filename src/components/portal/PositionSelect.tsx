import { useMemo, useState } from 'react'
import { Check, ChevronsUpDown, X } from 'lucide-react'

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

/** "Centre-Back (CB)" -> "CB" */
const acronym = (name: string) => name.match(/\(([^)]+)\)\s*$/)?.[1] ?? name

export function PositionSelect({ positions, totals, value, onChange, disabled }: PositionSelectProps) {
  const [open, setOpen] = useState(false)
  const selected = new Set(value)

  const groups = useMemo(() => {
    const map = new Map<string, Position[]>()
    for (const p of positions) {
      const key = p.category ?? 'Other'
      map.set(key, [...(map.get(key) ?? []), p])
    }
    return [...map]
  }, [positions])

  const toggle = (name: string) =>
    onChange(selected.has(name) ? value.filter((v) => v !== name) : [...value, name])

  const summary =
    value.length === 0
      ? 'All positions'
      : value.length <= 3
        ? value.map(acronym).join(', ')
        : `${value.length} positions`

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
              {groups.map(([category, items]) => (
                <CommandGroup key={category} heading={category}>
                  {items.map((p) => {
                    const isSelected = selected.has(p.name)
                    return (
                      <CommandItem key={p.name} value={p.name} onSelect={() => toggle(p.name)}>
                        <span
                          className={cn(
                            'flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-smooth',
                            isSelected
                              ? 'border-primary bg-primary text-primary-foreground'
                              : 'border-input',
                          )}
                        >
                          {isSelected && <Check className="h-3 w-3" />}
                        </span>
                        <span className="flex-1">{p.name}</span>
                        <span className="text-xs tabular-nums text-muted-foreground">
                          {totals[p.name] ?? 0}
                        </span>
                      </CommandItem>
                    )
                  })}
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
