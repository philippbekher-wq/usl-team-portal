# Design rules

Stack: React + Vite + TypeScript + Tailwind + shadcn/ui + lucide-react.

Design system first:
- Define ALL colors as HSL CSS variables in src/index.css (:root and .dark),
  and map them in tailwind.config.ts. Include: background, foreground, primary,
  primary-glow, secondary, muted, accent, border, card.
- Also define tokens for gradients (--gradient-primary, --gradient-subtle),
  shadows (--shadow-soft, --shadow-glow), and transitions (--transition-smooth).
- NEVER use raw colors in components (no text-white, bg-blue-500, #hex).
  Only semantic tokens (bg-primary, text-muted-foreground, etc.).
- Customize shadcn components with variants (e.g. button "hero", "soft")
  instead of one-off class overrides.

Visual style:
- Generous whitespace, max-w-6xl containers, py-20+ sections on landing pages
- Rounded-xl/2xl cards, subtle borders, soft layered shadows
- One vibrant primary color with a soft gradient accent, neutral everything else
- Clear type hierarchy: large bold headings (tracking-tight), muted body text
- Subtle hover states and transitions on every interactive element
- Fully responsive, mobile checked

Process:
- Before building screens, show me the design tokens and wait for approval.
- After building a screen, screenshot it (Playwright) at 1440px and 390px,
  list visual issues, and fix them before telling me it's done.