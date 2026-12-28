// Minimal client for Supabase Auth and PostgREST. Kept in one file so it can be
// replaced by @supabase/supabase-js. Authorisation is enforced by the database.
import type { Key } from '../i18n/en.ts'
import { read, write } from './storage.ts'

export type Session = { access_token: string; refresh_token: string; expires_at: number; user_id: string }
export class ApiError extends Error {
  constructor(public key: Key) { super(key) }
}
const codes: Record<string, Key> = {
  invalid_credentials: 'errCredentials', email_not_confirmed: 'errUnconfirmed', user_already_exists: 'errExists',
  weak_password: 'errWeak', over_request_rate_limit: 'errRate', over_email_send_rate_limit: 'errRate',
}
const STORE = 'nota.session'

export function createClient(url: string, anonKey: string, fetcher: typeof fetch = (...a) => fetch(...a)) {
  let memory: Session | null = null
  let refreshing: Promise<Session | null> | null = null
  const listeners = new Set<() => void>()
  const configured = Boolean(url && anonKey)

  const stored = (): Session | null => {
    const raw = read(STORE)
    if (!raw) return memory
    try { return JSON.parse(raw) as Session } catch { return null }
  }
  const save = (s: Session | null) => {
    memory = s
    write(STORE, s && JSON.stringify(s))
    listeners.forEach((l) => l())
  }

  async function call(path: string, init: { method?: string; body?: unknown; token?: string; prefer?: string } = {}) {
    if (!configured) throw new ApiError('errConfig')
    let res: Response
    try {
      res = await fetcher(url.replace(/\/$/, '') + path, {
        method: init.method ?? 'GET',
        headers: {
          apikey: anonKey, 'Content-Type': 'application/json',
          Authorization: `Bearer ${init.token ?? anonKey}`,
          ...(init.prefer ? { Prefer: init.prefer } : {}),
        },
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
      })
    } catch { throw new ApiError('errNetwork') }
    const data = await res.json().catch(() => null)
    if (!res.ok) throw new ApiError(res.status === 429 ? 'errRate' : codes[data?.error_code] ?? 'errGeneric')
    return data
  }

  const toSession = (d: any): Session => ({
    access_token: d.access_token, refresh_token: d.refresh_token, user_id: d.user.id,
    expires_at: Math.floor(Date.now() / 1000) + d.expires_in,
  })

  async function session(): Promise<Session | null> {
    const s = stored()
    if (!s || s.expires_at - 30 > Date.now() / 1000) return s
    // One refresh at a time: refresh tokens are single-use.
    refreshing ??= call('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: s.refresh_token } })
      .then((d) => { const next = toSession(d); save(next); return next })
      .catch((e: ApiError) => { if (e.key === 'errNetwork' || e.key === 'errRate') throw e; save(null); return null })
      .finally(() => { refreshing = null })
    return refreshing
  }

  async function rest(path: string, init: { method?: string; body?: unknown; prefer?: string } = {}) {
    const s = await session()
    if (!s) throw new ApiError('errSession')
    return call('/rest/v1/' + path, { ...init, token: s.access_token })
  }

  return {
    configured, session, rest,
    async rpc(name: string, args: Record<string, unknown> = {}) {
      const s = await session()
      if (!s) throw new ApiError('errSession')
      return call('/rest/v1/rpc/' + encodeURIComponent(name), { method: 'POST', body: args, token: s.access_token })
    },
    rpcPublic(name: string, args: Record<string, unknown> = {}) {
      return call('/rest/v1/rpc/' + encodeURIComponent(name), { method: 'POST', body: args, token: anonKey })
    },
    async upload(bucket: string, path: string, file: File) {
      if (!configured) throw new ApiError('errConfig')
      const s = await session()
      if (!s) throw new ApiError('errSession')
      let res: Response
      try {
        res = await fetcher(url.replace(/\/$/, '') + '/storage/v1/object/' + encodeURIComponent(bucket) + '/' + path.split('/').map(encodeURIComponent).join('/'), {
          method: 'POST',
          headers: { apikey: anonKey, Authorization: `Bearer ${s.access_token}`, 'Content-Type': file.type, 'x-upsert': 'false' },
          body: file,
        })
      } catch { throw new ApiError('errNetwork') }
      if (!res.ok) throw new ApiError(res.status === 413 ? 'errTooLarge' : 'errGeneric')
      return res.json().catch(() => ({}))
    },
    async createSignedUrl(bucket: string, path: string, expiresIn = 300): Promise<string> {
      const s = await session()
      if (!s) throw new ApiError('errSession')
      const encoded = path.split('/').map(encodeURIComponent).join('/')
      let res: Response
      try {
        res = await fetcher(url.replace(/\/$/, '') + '/storage/v1/object/sign/' + encodeURIComponent(bucket) + '/' + encoded, {
          method: 'POST', headers: { apikey: anonKey, Authorization: `Bearer ${s.access_token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ expiresIn }),
        })
      } catch { throw new ApiError('errNetwork') }
      const data = await res.json().catch(() => null)
      if (!res.ok || !data?.signedURL) throw new ApiError('errGeneric')
      return url.replace(/\/$/, '') + '/storage/v1' + data.signedURL
    },
    publicStorageUrl(bucket: string, path: string): string {
      return url.replace(/\/$/, '') + '/storage/v1/object/public/' + encodeURIComponent(bucket) + '/' + path.split('/').map(encodeURIComponent).join('/')
    },
    current: stored,
    onChange(l: () => void) { listeners.add(l); return () => { listeners.delete(l) } },

    async consumeAuthCallback(hash: string): Promise<'signup' | 'recovery' | null> {
      const params = new URLSearchParams(hash.replace(/^#/, ''))
      const accessToken = params.get('access_token')
      const refreshToken = params.get('refresh_token')
      const type = params.get('type')
      if (!accessToken || !refreshToken || (type !== 'signup' && type !== 'recovery')) return null
      const user = await call('/auth/v1/user', { token: accessToken })
      if (!user?.id) throw new ApiError('errGeneric')
      save({
        access_token: accessToken,
        refresh_token: refreshToken,
        user_id: user.id,
        expires_at: Math.floor(Date.now() / 1000) + Math.max(60, Number(params.get('expires_in') ?? 3600)),
      })
      return type
    },
    async signUp(email: string, password: string, meta: Record<string, string>, redirectTo: string) {
      const d = await call(`/auth/v1/signup?redirect_to=${encodeURIComponent(redirectTo)}`, { method: 'POST', body: { email, password, data: meta } })
      if (d.access_token) save(toSession(d))
      return { signedIn: Boolean(d.access_token) }
    },
    async signIn(email: string, password: string) {
      save(toSession(await call('/auth/v1/token?grant_type=password', { method: 'POST', body: { email, password } })))
    },
    async signOut() {
      const s = stored()
      save(null) // forget locally even if the server cannot be reached
      if (s) await call('/auth/v1/logout?scope=local', { method: 'POST', token: s.access_token }).catch(() => {})
    },
    recover: (email: string, redirectTo: string) =>
      call(`/auth/v1/recover?redirect_to=${encodeURIComponent(redirectTo)}`, { method: 'POST', body: { email } }),
    async updatePassword(token: string, password: string) {
      await call('/auth/v1/user', { method: 'PUT', token, body: { password } })
    },
  }
}
export type Client = ReturnType<typeof createClient>

/** Reads the token from a password-recovery link. Other token links are ignored. */
export function recoveryToken(hash: string): string | null {
  const p = new URLSearchParams(hash.replace(/^#/, ''))
  return p.get('type') === 'recovery' ? p.get('access_token') : null
}
