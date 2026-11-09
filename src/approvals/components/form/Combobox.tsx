import { useMemo, useState } from 'react'
import { Check, ChevronsUpDown, Plus, X } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'

/** Lowercase, strip accents and collapse whitespace, so "andres" finds "Andrés". */
const searchKey = (value: string) =>
  value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim()

/** Same trimmed, case-insensitive match the server applies to new names. */
const nameKey = (value: string) => value.trim().replace(/\s+/g, ' ').toLowerCase()

const MAX_VISIBLE = 50

export type ComboboxOption = { id: string; label: string; hint?: string | null }

type MultiComboboxProps = {
  id: string
  options: ComboboxOption[]
  value: string[]
  onChange: (ids: string[]) => void
  placeholder: string
  searchPlaceholder: string
  emptyText: string
  loading?: boolean
  invalid?: boolean
  /** Picking another option replaces the current one once this many are selected. */
  max?: number
  /** Only list options after this many typed characters (for very long lists). */
  minSearchLength?: number
  /** Free-typed names; omit to disallow them. */
  newNames?: string[]
  onNewNamesChange?: (names: string[]) => void
  createLabel?: (name: string) => string
}

export function MultiCombobox({
  id,
  options,
  value,
  onChange,
  placeholder,
  searchPlaceholder,
  emptyText,
  loading,
  invalid,
  max,
  minSearchLength = 0,
  newNames,
  onNewNamesChange,
  createLabel,
}: MultiComboboxProps) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')

  const indexed = useMemo(() => options.map((o) => ({ ...o, key: searchKey(`${o.label} ${o.hint ?? ''}`) })), [options])
  const q = searchKey(query)
  const tooShort = q.length < minSearchLength
  const matches = useMemo(
    () => (tooShort ? [] : indexed.filter((o) => o.key.includes(q)).slice(0, MAX_VISIBLE)),
    [indexed, q, tooShort],
  )

  const selected = useMemo(() => {
    const byId = new Map(options.map((o) => [o.id, o]))
    return value.map((v) => byId.get(v)).filter((o): o is ComboboxOption => !!o)
  }, [options, value])

  const typed = query.trim().replace(/\s+/g, ' ')
  const canCreate =
    !!onNewNamesChange &&
    typed.length > 0 &&
    !options.some((o) => nameKey(o.label) === nameKey(typed)) &&
    !newNames?.some((n) => nameKey(n) === nameKey(typed))

  const toggle = (optionId: string) => {
    if (value.includes(optionId)) {
      onChange(value.filter((v) => v !== optionId))
    } else if (max === 1) {
      onChange([optionId])
      onNewNamesChange?.([])
      setOpen(false)
    } else {
      onChange([...value, optionId])
    }
    setQuery('')
  }

  const create = () => {
    if (max === 1) {
      onChange([])
      onNewNamesChange?.([typed])
      setOpen(false)
    } else {
      onNewNamesChange?.([...(newNames ?? []), typed])
    }
    setQuery('')
  }

  const count = selected.length + (newNames?.length ?? 0)

  return (
    <div className="space-y-2">
      <Popover
        open={open}
        onOpenChange={(next) => {
          setOpen(next)
          if (!next) setQuery('')
        }}
      >
        <PopoverTrigger asChild>
          <Button
            id={id}
            type="button"
            variant="outline"
            role="combobox"
            aria-expanded={open}
            aria-invalid={invalid}
            className={cn('w-full justify-between font-normal', invalid && 'border-destructive/50')}
          >
            <span className={cn('truncate', count === 0 && 'text-muted-foreground')}>
              {count === 0 ? placeholder : `${count} selected`}
            </span>
            <ChevronsUpDown className="text-muted-foreground" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-[var(--radix-popover-trigger-width)]">
          <Command shouldFilter={false}>
            <CommandInput placeholder={searchPlaceholder} value={query} onValueChange={setQuery} />
            <CommandList>
              {loading ? (
                <div className="py-6 text-center text-sm text-muted-foreground">Loading…</div>
              ) : tooShort ? (
                <div className="py-6 text-center text-sm text-muted-foreground">
                  Type at least {minSearchLength} letters to search.
                </div>
              ) : (
                !canCreate && <CommandEmpty>{emptyText}</CommandEmpty>
              )}
              {!tooShort && !loading && (
                <CommandGroup>
                  {matches.map((option) => (
                    <CommandItem key={option.id} value={option.id} onSelect={() => toggle(option.id)}>
                      <span
                        className={cn(
                          'flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-smooth',
                          value.includes(option.id) ? 'border-accent bg-accent text-accent-foreground' : 'border-input',
                        )}
                      >
                        {value.includes(option.id) && <Check className="h-3 w-3" />}
                      </span>
                      <span className="flex-1 truncate">{option.label}</span>
                      {option.hint && <span className="truncate text-xs text-muted-foreground">{option.hint}</span>}
                    </CommandItem>
                  ))}
                  {canCreate && (
                    <CommandItem value={`create:${typed}`} onSelect={create}>
                      <Plus className="h-4 w-4 shrink-0 text-accent" />
                      <span className="flex-1 truncate font-medium">{createLabel?.(typed) ?? `Add “${typed}”`}</span>
                    </CommandItem>
                  )}
                </CommandGroup>
              )}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>

      {count > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {selected.map((option) => (
            <li key={option.id}>
              <Chip label={option.label} onRemove={() => onChange(value.filter((v) => v !== option.id))} />
            </li>
          ))}
          {newNames?.map((name) => (
            <li key={name}>
              <Chip
                label={name}
                note="Unverified"
                onRemove={() => onNewNamesChange?.(newNames.filter((n) => n !== name))}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function Chip({ label, note, onRemove }: { label: string; note?: string; onRemove: () => void }) {
  return (
    <Badge variant="secondary" className="max-w-full gap-1 py-1 pl-2.5 pr-1 font-medium">
      <span className="truncate">{label}</span>
      {note && <span className="shrink-0 font-normal text-muted-foreground">· {note}</span>}
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Remove ${label}`}
        className="shrink-0 rounded-md p-0.5 text-muted-foreground transition-smooth hover:bg-background hover:text-foreground"
      >
        <X className="h-3 w-3" />
      </button>
    </Badge>
  )
}

/** Single-select list in the same style as the multi-select. */
export function SelectCombobox({
  id,
  options,
  value,
  onChange,
  placeholder,
  invalid,
  loading,
}: {
  id: string
  options: { value: string; label: string }[]
  value: string
  onChange: (value: string) => void
  placeholder: string
  invalid?: boolean
  loading?: boolean
}) {
  const [open, setOpen] = useState(false)
  const current = options.find((o) => o.value === value)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-invalid={invalid}
          className={cn('w-full justify-between font-normal', invalid && 'border-destructive/50')}
        >
          <span className={cn('truncate', !current && 'text-muted-foreground')}>{current?.label ?? placeholder}</span>
          <ChevronsUpDown className="text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[var(--radix-popover-trigger-width)]">
        <Command>
          <CommandList>
            {loading && <div className="py-6 text-center text-sm text-muted-foreground">Loading…</div>}
            <CommandGroup>
              {options.map((option) => (
                <CommandItem
                  key={option.value}
                  value={option.label}
                  onSelect={() => {
                    onChange(option.value)
                    setOpen(false)
                  }}
                >
                  <Check className={cn('h-4 w-4 shrink-0 text-accent', option.value !== value && 'opacity-0')} />
                  {option.label}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
