import type { SupabaseClient } from '@supabase/supabase-js'

import { supabase } from '@/lib/supabase'
import type { Database } from '@/approvals/lib/database.types'

// The app's shared client, typed with this feature's own generated types so that
// src/lib/database.types.ts stays untouched and the feature can be removed cleanly.
export const db = supabase as unknown as SupabaseClient<Database>
