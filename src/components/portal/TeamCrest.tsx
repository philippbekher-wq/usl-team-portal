import { cn } from '@/lib/utils'

type TeamCrestProps = {
  initials: string
  className?: string
}

/** Placeholder crest until real club logos come from Airtable. */
export function TeamCrest({ initials, className }: TeamCrestProps) {
  return (
    <svg viewBox="0 0 80 92" className={cn('h-24 w-auto', className)} role="img" aria-label="Team crest">
      <defs>
        <linearGradient id="crest-fill" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="hsl(var(--primary-glow))" />
          <stop offset="100%" stopColor="hsl(var(--primary))" />
        </linearGradient>
      </defs>
      <path
        d="M40 2 L76 12 V46 C76 68 60 83 40 90 C20 83 4 68 4 46 V12 Z"
        fill="url(#crest-fill)"
        className="stroke-card"
        strokeWidth="3"
      />
      <path d="M4 34 L76 22 V30 L4 42 Z" className="fill-accent" />
      <text
        x="40"
        y="64"
        textAnchor="middle"
        className="fill-primary-foreground font-display"
        fontSize="22"
        fontWeight="700"
        letterSpacing="1"
      >
        {initials}
      </text>
    </svg>
  )
}
