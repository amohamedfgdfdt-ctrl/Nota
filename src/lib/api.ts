import { createClient } from './supabase.ts'

declare const __SUPABASE_URL__: string
declare const __SUPABASE_ANON_KEY__: string
export const api = createClient(__SUPABASE_URL__, __SUPABASE_ANON_KEY__)

let adminCache: { userId: string; value: boolean } | null = null
let adminRequest: { userId: string; promise: Promise<boolean> } | null = null

// Reuse the admin check across workspace route mounts. Auth changes invalidate
// the cache so a sign-out or account switch can never retain the previous role.
api.onChange(() => {
  adminCache = null
  adminRequest = null
})

export async function isPlatformAdmin(): Promise<boolean> {
  const session = await api.session()
  if (!session) return false
  if (adminCache?.userId === session.user_id) return adminCache.value
  if (adminRequest?.userId === session.user_id) return adminRequest.promise

  const userId = session.user_id
  const promise = api.rpc('is_platform_admin')
    .then((value) => value === true)
    .then((value) => {
      if (api.current()?.user_id === userId) adminCache = { userId, value }
      return value
    })
    .catch(() => false)
    .finally(() => {
      if (adminRequest?.promise === promise) adminRequest = null
    })
  adminRequest = { userId, promise }
  return promise
}
