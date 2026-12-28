import { useCallback, useEffect, useState } from 'react'
import { useI18n, type Locale } from '../i18n/index.tsx'
import type { Key } from '../i18n/en.ts'
import { api } from '../lib/api.ts'
import { ApiError } from '../lib/supabase.ts'
import { profileSchema } from '../lib/validation.ts'
import { Link, navigate } from '../lib/router.tsx'
import { Button, Field, Select, field, Notice, secondary } from '../components/ui.tsx'
import { Workspace } from '../components/Workspace.tsx'
import { useForm } from './Auth.tsx'

type Data = {
  profile: { display_name: string; account_type: 'individual' | 'business' | 'provider'; created_at: string }
  memberships: { role: 'owner' | 'admin' | 'member'; organizations: { name: string } }[]
  provider: { status: Key; kind: Key } | null
}

export function Account() {
  const { t, date, locale, setLocale } = useI18n()
  const f = useForm()
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState<Key | null>(null)

  const load = useCallback(async () => {
    setError(null)
    try {
      const s = await api.session()
      if (!s) return navigate('/login', true)
      const id = encodeURIComponent(s.user_id)
      const [profiles, memberships, providers] = await Promise.all([
        api.rest(`profiles?id=eq.${id}&select=display_name,account_type,created_at`),
        api.rest(`organization_members?user_id=eq.${id}&select=role,organizations(name)`),
        api.rest(`providers?owner_user_id=eq.${id}&select=status,kind`),
      ])
      if (!profiles[0]) throw new ApiError('errGeneric')
      setData({ profile: profiles[0], memberships, provider: providers[0] ?? null })
    } catch (x) { setError(x instanceof ApiError ? x.key : 'errGeneric') }
  }, [])
  useEffect(() => { void load() }, [load])

  const logout = async () => { await api.signOut(); navigate('/') }
  if (!data) return (
    <Workspace title={t('accountTitle')}>
      {error ? <div className="space-y-3"><Notice tone="error">{t(error)}</Notice>
        <div className="flex gap-3"><Button onClick={load}>{t('retry')}</Button><button type="button" className={secondary} onClick={logout}>{t('logout')}</button></div></div>
        : <p role="status">{t('loading')}</p>}
    </Workspace>
  )
  const { profile, memberships, provider } = data
  const row = (label: Key, value: string) => (
    <div key={label + value} className="flex justify-between gap-4 border-b border-deep/15 py-3"><dt className="text-forest/70">{t(label)}</dt><dd className="font-semibold">{value}</dd></div>
  )
  const changeLanguage = async (next: Locale) => {
    setLocale(next)
    const s = await api.session().catch(() => null)
    if (s) await api.rest(`profiles?id=eq.${encodeURIComponent(s.user_id)}`, { method: 'PATCH', body: { locale: next } }).catch(() => {})
  }
  return (
    <Workspace title={t('accountTitle')}>
      <div className="mb-6"><Link to="/assets" className="inline-flex min-h-11 items-center rounded-lg bg-emerald px-5 font-semibold text-forest hover:bg-champagne">{t('assetsTitle')}</Link></div>
      <dl className="mb-6">
        {row('accountType', t(profile.account_type))}
        {row('memberSince', date(profile.created_at))}
        {memberships.flatMap((m) => [row('organisation', m.organizations.name), row('role', t(m.role))])}
        {provider && row('providerKind', t(provider.kind))}
        {provider && row('status', t(provider.status))}
      </dl>
      {provider && provider.status !== 'verified' && <div className="mb-6"><Notice>{t('unverifiedNote')}</Notice></div>}
      <form noValidate className="space-y-3" onSubmit={f.submit(profileSchema, async (d) => {
        const s = await api.session()
        if (!s) return navigate('/login', true)
        await api.rest(`profiles?id=eq.${encodeURIComponent(s.user_id)}`, { method: 'PATCH', body: d })
      })}>
        <Field name="display_name" label="name" defaultValue={profile.display_name} error={f.errors.display_name} />
        {f.error && <Notice tone="error">{t(f.error)}</Notice>}
        {f.done && <Notice>{t('saved')}</Notice>}
        <Button type="submit" disabled={f.busy}>{t('save')}</Button>
      </form>
      <label className="mt-8 block text-sm font-semibold">{t('interfaceLanguage')}
        <Select className={`${field} mt-1.5 font-normal`} value={locale} onChange={(e) => changeLanguage(e.target.value as Locale)}>
          <option value="en">English</option><option value="ar">العربية</option>
        </Select>
      </label>
      <button type="button" className={`${secondary} mt-8`} onClick={logout}>{t('logout')}</button>
    </Workspace>
  )
}
