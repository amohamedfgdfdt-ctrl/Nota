import { useCallback, useEffect, useState } from 'react'
import { useI18n } from '../i18n/index.tsx'
import type { Key } from '../i18n/en.ts'
import { api } from '../lib/api.ts'
import { ApiError } from '../lib/supabase.ts'
import { Link, navigate } from '../lib/router.tsx'
import { Workspace } from '../components/Workspace.tsx'
import { Notice, primary, secondary } from '../components/ui.tsx'

type Asset = {
  id: string
  nota_id: string
  name: string
  brand: string | null
  model: string | null
  status: 'active' | 'archived'
  created_at: string
  asset_categories: { key: string; name_en: string; name_ar: string } | { key: string; name_en: string; name_ar: string }[]
}

export function DashboardContent() {
  const { t, locale, date } = useI18n()
  const [assets, setAssets] = useState<Asset[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<Key | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      if (!(await api.session())) return navigate('/login', true)
      const rows = await api.rest(
        'assets?select=id,nota_id,name,brand,model,status,created_at,asset_categories(key,name_en,name_ar)&order=created_at.desc',
      )
      setAssets(rows as Asset[])
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.key : 'errGeneric')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void load() }, [load])

  const active = assets.filter((asset) => asset.status === 'active').length
  const archived = assets.filter((asset) => asset.status === 'archived').length
  const formatNumber = (value: number) => new Intl.NumberFormat(locale === 'ar' ? 'ar-EG' : 'en').format(value)
  const categoryName = (asset: Asset) => {
    const category = Array.isArray(asset.asset_categories) ? asset.asset_categories[0] : asset.asset_categories
    if (!category) return '—'
    return locale === 'ar' ? category.name_ar : category.name_en
  }

  return (
    <>
      {error && <div className="mb-5"><Notice tone="error">{t(error)}</Notice></div>}
      {loading ? (
        <div className="rounded-2xl border border-deep/10 bg-white p-8 text-center text-forest/60" role="status">{t('loading')}</div>
      ) : (
        <div className="space-y-7">
          <section aria-label={t('dashboardTitle')} className="grid gap-3 sm:grid-cols-3">
            {([
              ['totalAssets', assets.length, '◇'],
              ['activeAssets', active, '✓'],
              ['archivedAssets', archived, '□'],
            ] as const).map(([label, value, symbol]) => (
              <div key={label} className="rounded-2xl border border-deep/10 bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-medium text-forest/65">{t(label)}</p>
                  <span aria-hidden="true" className="grid size-9 place-items-center rounded-xl bg-cream text-lg text-deep">{symbol}</span>
                </div>
                <p className="mt-4 text-3xl font-semibold tracking-tight text-deep" dir="ltr">{formatNumber(value)}</p>
              </div>
            ))}
          </section>

          <section className="rounded-2xl border border-deep/10 bg-white p-5 shadow-sm sm:p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold text-deep">{t('recentAssets')}</h2>
                <p className="mt-1 text-sm text-forest/60">{t('recentAssetsHint')}</p>
              </div>
              <Link to="/assets" className={secondary}>{t('viewAllAssets')}</Link>
            </div>

            {assets.length === 0 ? (
              <div className="rounded-xl border border-dashed border-deep/20 bg-cream/50 px-5 py-10 text-center">
                <span aria-hidden="true" className="mx-auto grid size-12 place-items-center rounded-xl bg-white text-2xl text-deep">＋</span>
                <h3 className="mt-3 font-semibold text-deep">{t('noAssets')}</h3>
                <p className="mx-auto mt-1 max-w-md text-sm leading-6 text-forest/65">{t('noAssetsBody')}</p>
                <Link to="/assets/new" className={primary + ' mt-5'}>{t('registerFirstAsset')}</Link>
              </div>
            ) : (
              <div className="divide-y divide-deep/10">
                {assets.slice(0, 5).map((asset) => (
                  <Link key={asset.id} to={`/assets/${asset.id}`}
                    className="flex min-w-0 items-center gap-3 py-4 first:pt-1 last:pb-1 hover:bg-cream/40">
                    <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-xl bg-cream text-xl text-deep">◇</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold text-deep">{asset.name}</span>
                      <span className="mt-0.5 block truncate text-xs text-forest/60" dir="auto">
                        {asset.nota_id} · {categoryName(asset)} · {date(asset.created_at)}
                      </span>
                    </span>
                    <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${asset.status === 'active' ? 'bg-emerald/10 text-deep' : 'bg-forest/10 text-forest/65'}`}>
                      {t(asset.status as Key)}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </section>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-deep p-5 text-cream sm:p-6">
            <div>
              <h2 className="font-semibold">{t('assetIdentityTitle')}</h2>
              <p className="mt-1 max-w-xl text-sm leading-6 text-cream/75">{t('assetIdentityBody')}</p>
            </div>
            <button type="button" onClick={() => void load()} className="min-h-10 rounded-lg border border-cream/35 px-4 text-sm font-semibold text-cream hover:bg-white/10">
              {t('refresh')}
            </button>
          </div>
        </div>
      )}
    </>
  )
}

export function Dashboard() {
  const { t } = useI18n()
  return (
    <Workspace
      title={t('dashboardTitle')}
      subtitle={t('dashboardSubtitle')}
      actions={<Link to="/assets/new" className={primary}>{t('addAsset')}</Link>}
    >
      <DashboardContent />
    </Workspace>
  )
}
