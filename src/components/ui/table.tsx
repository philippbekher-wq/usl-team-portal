import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'

import { cn } from '@/lib/utils'

const Table = React.forwardRef<
  HTMLTableElement,
  React.HTMLAttributes<HTMLTableElement> & { containerClassName?: string }
>(({ className, containerClassName, ...props }, ref) => (
  <div className={cn('relative w-full overflow-auto', containerClassName)}>
    <table ref={ref} className={cn('w-full caption-bottom text-sm', className)} {...props} />
  </div>
))
Table.displayName = 'Table'

const tableHeaderVariants = cva('[&_tr]:border-b', {
  variants: {
    variant: {
      default: '',
      sticky:
        'sticky top-0 z-[1] bg-card shadow-[inset_0_-1px_0_hsl(var(--border))] [&_tr]:border-b-0',
    },
  },
  defaultVariants: { variant: 'default' },
})

const TableHeader = React.forwardRef<
  HTMLTableSectionElement,
  React.HTMLAttributes<HTMLTableSectionElement> & VariantProps<typeof tableHeaderVariants>
>(({ className, variant, ...props }, ref) => (
  <thead ref={ref} className={cn(tableHeaderVariants({ variant }), className)} {...props} />
))
TableHeader.displayName = 'TableHeader'

const tableBodyVariants = cva('[&_tr:last-child]:border-0', {
  variants: {
    variant: {
      default: '',
      striped: '[&_tr:nth-child(even)]:bg-secondary/40',
    },
  },
  defaultVariants: { variant: 'default' },
})

const TableBody = React.forwardRef<
  HTMLTableSectionElement,
  React.HTMLAttributes<HTMLTableSectionElement> & VariantProps<typeof tableBodyVariants>
>(({ className, variant, ...props }, ref) => (
  <tbody ref={ref} className={cn(tableBodyVariants({ variant }), className)} {...props} />
))
TableBody.displayName = 'TableBody'

const TableRow = React.forwardRef<HTMLTableRowElement, React.HTMLAttributes<HTMLTableRowElement>>(
  ({ className, ...props }, ref) => (
    <tr
      ref={ref}
      className={cn(
        'border-b border-border/60 transition-smooth hover:!bg-accent/[0.06] data-[state=selected]:bg-muted',
        className,
      )}
      {...props}
    />
  ),
)
TableRow.displayName = 'TableRow'

const TableHead = React.forwardRef<
  HTMLTableCellElement,
  React.ThHTMLAttributes<HTMLTableCellElement>
>(({ className, ...props }, ref) => (
  <th
    ref={ref}
    className={cn(
      'h-11 whitespace-nowrap px-3 text-left align-middle text-xs font-semibold uppercase tracking-wider text-muted-foreground',
      className,
    )}
    {...props}
  />
))
TableHead.displayName = 'TableHead'

const TableCell = React.forwardRef<
  HTMLTableCellElement,
  React.TdHTMLAttributes<HTMLTableCellElement>
>(({ className, ...props }, ref) => (
  <td ref={ref} className={cn('px-3 py-3 align-middle', className)} {...props} />
))
TableCell.displayName = 'TableCell'

export { Table, TableHeader, TableBody, TableRow, TableHead, TableCell }
