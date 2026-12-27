import { createClient } from './supabase.ts'

declare const __SUPABASE_URL__: string
declare const __SUPABASE_ANON_KEY__: string
export const api = createClient(__SUPABASE_URL__, __SUPABASE_ANON_KEY__)
