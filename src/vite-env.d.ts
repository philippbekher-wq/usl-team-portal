/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string
  readonly VITE_SUPABASE_PUBLISHABLE_KEY: string
  /** "true" turns on the Image Rights Approvals tab. Read at build time. */
  readonly VITE_FEATURE_APPROVALS?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
