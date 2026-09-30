import { cn } from '@/lib/utils'

type ConfidentialWatermarkProps = {
  className?: string
}

/**
 * Decorative overlay for the content area. Sits above the cards so it also
 * covers chart and table surfaces, but never intercepts clicks or selection.
 */
export function ConfidentialWatermark({ className }: ConfidentialWatermarkProps) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'confidential-watermark pointer-events-none absolute inset-0 z-20 select-none',
        className,
      )}
    />
  )
}
