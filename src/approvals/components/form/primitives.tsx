import type { ReactNode } from 'react'
import { AlertTriangle, Check, Info } from 'lucide-react'
import { cva, type VariantProps } from 'class-variance-authority'

import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'

/** Label, helper text and inline error around any input. */
export function Field({
  label,
  htmlFor,
  required,
  help,
  error,
  children,
  className,
}: {
  label: ReactNode
  htmlFor?: string
  required?: boolean
  help?: ReactNode
  error?: string
  children: ReactNode
  className?: string
}) {
  return (
    <div className={cn('space-y-2', className)} data-invalid={error ? true : undefined}>
      <Label htmlFor={htmlFor} className="block leading-snug">
        {label}
        {required && (
          <span className="ml-0.5 text-destructive" aria-hidden>
            *
          </span>
        )}
      </Label>
      {help && <div className="text-sm text-muted-foreground">{help}</div>}
      {children}
      {error && <p className="text-sm text-destructive animate-in fade-in-0 duration-200">{error}</p>}
    </div>
  )
}

/** Smoothly opens and closes conditional fields, and takes them out of the tab order when closed. */
export function Reveal({ open, children }: { open: boolean; children: ReactNode }) {
  return (
    <div
      className={cn(
        'grid transition-[grid-template-rows,opacity,visibility,margin] duration-300 ease-smooth',
        // The zero margin stops a closed panel leaving a gap in its parent's spacing.
        open ? 'visible grid-rows-[1fr] opacity-100' : 'invisible !mt-0 grid-rows-[0fr] opacity-0',
      )}
      inert={!open}
    >
      {/* The negative margin keeps input focus rings from being clipped. */}
      <div className="-m-1 min-h-0 overflow-hidden p-1">{children}</div>
    </div>
  )
}

const noticeVariants = cva('flex items-start gap-2.5 rounded-xl border p-3.5 text-sm', {
  variants: {
    variant: {
      info: 'border-border bg-secondary/60 text-muted-foreground',
      warning: 'border-warning/25 bg-warning-soft text-foreground',
    },
  },
  defaultVariants: { variant: 'info' },
})

export function Notice({
  variant,
  children,
  className,
}: VariantProps<typeof noticeVariants> & { children: ReactNode; className?: string }) {
  const Icon = variant === 'warning' ? AlertTriangle : Info
  return (
    <div className={noticeVariants({ variant, className })}>
      <Icon className={cn('mt-0.5 h-4 w-4 shrink-0', variant === 'warning' ? 'text-warning' : 'text-primary')} />
      <div>{children}</div>
    </div>
  )
}

const optionClasses =
  'flex cursor-pointer items-start gap-3 rounded-xl border bg-card p-3.5 text-sm transition-smooth hover:border-muted-foreground/40 hover:bg-secondary/40 has-[:checked]:border-accent has-[:checked]:bg-accent/5 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring/30 has-[:disabled]:pointer-events-none has-[:disabled]:opacity-50'

/** One-of-several choice, shown as cards. Values are strings; map booleans at the call site. */
export function ChoiceGroup<T extends string>({
  name,
  value,
  options,
  onChange,
  columns = 3,
  disabled,
  invalid,
}: {
  name: string
  value: T | ''
  options: { value: T; label: string; help?: string }[]
  onChange: (value: T) => void
  columns?: 2 | 3
  disabled?: boolean
  invalid?: boolean
}) {
  return (
    <div
      role="radiogroup"
      aria-invalid={invalid}
      className={cn('grid grid-cols-1 gap-2.5', columns === 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-2')}
    >
      {options.map((option) => (
        <label key={option.value} className={cn(optionClasses, invalid && 'border-destructive/50')}>
          <input
            type="radio"
            name={name}
            value={option.value}
            checked={value === option.value}
            disabled={disabled}
            onChange={() => onChange(option.value)}
            className="peer sr-only"
          />
          <span
            aria-hidden
            className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-input transition-smooth peer-checked:border-[5px] peer-checked:border-accent"
          />
          <span className="min-w-0 break-words">
            <span className="block font-medium">{option.label}</span>
            {option.help && <span className="mt-0.5 block text-muted-foreground">{option.help}</span>}
          </span>
        </label>
      ))}
    </div>
  )
}

/** Many-of-several choice. */
export function CheckboxGroup<T extends string>({
  values,
  options,
  onChange,
  columns = 1,
  invalid,
}: {
  values: T[]
  options: { value: T; label: string }[]
  onChange: (values: T[]) => void
  columns?: 1 | 2
  invalid?: boolean
}) {
  return (
    <div className={cn('grid gap-2.5', columns === 2 ? 'grid-cols-2' : 'grid-cols-1')}>
      {options.map((option) => {
        const checked = values.includes(option.value)
        return (
          <label key={option.value} className={cn(optionClasses, 'items-center', invalid && 'border-destructive/50')}>
            <input
              type="checkbox"
              checked={checked}
              onChange={() =>
                onChange(checked ? values.filter((v) => v !== option.value) : [...values, option.value])
              }
              className="peer sr-only"
            />
            <span
              aria-hidden
              className={cn(
                'flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-smooth',
                checked ? 'border-accent bg-accent text-accent-foreground' : 'border-input',
              )}
            >
              {checked && <Check className="h-3 w-3" />}
            </span>
            <span className="font-medium">{option.label}</span>
          </label>
        )
      })}
    </div>
  )
}

/** A numbered section of the form. */
export function FormSection({
  number,
  title,
  description,
  children,
}: {
  number: number
  title: string
  description?: string
  children: ReactNode
}) {
  return (
    <section className="rounded-2xl border bg-card p-6 shadow-soft">
      <div className="mb-5 flex items-start gap-3">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-secondary text-sm font-semibold tabular-nums text-secondary-foreground">
          {number}
        </span>
        <div className="space-y-0.5 pt-0.5">
          <h2 className="text-xl leading-tight">{title}</h2>
          {description && <p className="text-sm text-muted-foreground">{description}</p>}
        </div>
      </div>
      <div className="space-y-5">{children}</div>
    </section>
  )
}
