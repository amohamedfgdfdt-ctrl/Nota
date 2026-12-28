import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import QRCode from 'qrcode'
import { useI18n } from '../i18n/index.tsx'
import type { Key } from '../i18n/en.ts'
import { api } from '../lib/api.ts'
import { ApiError } from '../lib/supabase.ts'
import { assetSchema, check, type Errors } from '../lib/validation.ts'
import { absoluteHref, Link, navigate } from '../lib/router.tsx'
import { Button, Field, FileField, LanguageSwitch, Select, field, Notice, primary, secondary } from '../components/ui.tsx'
import { Workspace } from '../components/Workspace.tsx'

function displayDate(value?: string | null) {
  if (!value) return ''
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  return match ? `${match[3]}/${match[2]}/${match[1]}` : value
}

function isoDate(value: string) {
  if (!value.trim()) return ''
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value.trim())
  if (!match) return ''
  const day = Number(match[1]), month = Number(match[2]), year = Number(match[3])
  const parsed = new Date(Date.UTC(year, month - 1, day))
  if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== month - 1 || parsed.getUTCDate() !== day) return ''
  return `${year.toString().padStart(4, '0')}-${month.toString().padStart(2, '0')}-${day.toString().padStart(2, '0')}`
}

type Category = { key: string; name_en: string; name_ar: string }
type OrganisationOption = { organization_id: string; role: 'owner' | 'admin' | 'member'; organizations: { name: string } | { name: string }[] }
type AssetRow = {
  id: string; nota_id: string; name: string; brand: string | null; model: string | null
  status: 'active' | 'archived'; is_public: boolean; created_at: string
  asset_categories: { key: string; name_en: string; name_ar: string } | { key: string; name_en: string; name_ar: string }[]
}
type CreatedAsset = { asset_id: string; nota_id: string; qr_token: string }
type ProviderOption = { provider_id: string; display_name: string; kind: string }
type ProviderAuthorization = { id: string; provider_id: string; expires_at: string | null; revoked_at: string | null; scopes: string[] }
type ServiceRecord = { id: string; service_type: string; service_date: string; description: string; provider_name_snapshot: string; provider_verified_at_creation: boolean; public_summary: string | null; is_public: boolean; created_at: string }
type ServiceRecordAmendment = { id: string; service_record_id: string; reason: string; correction: { description?: string; public_summary?: string | null }; created_at: string }
type Passport = {
  nota_id: string; name: string; category: Category; brand: string | null; model: string | null
  description: string | null; registered_at: string; status: string; ownership_status: string
  images: { bucket: string; path: string }[]; timeline: { type: string; at: string }[]
  service_history?: { service_type: string; service_date: string; provider_name: string; provider_verified: boolean; summary: string | null; recorded_at: string }[]
}

function categoryName(category: AssetRow['asset_categories'] | Category, locale: 'en' | 'ar') {
  const c = Array.isArray(category) ? category[0] : category
  if (!c) return '—'
  return locale === 'ar' ? c.name_ar : c.name_en
}

async function uploadFilesToAsset(assetId: string, notaId: string, files: { file: File; publicImage: boolean }[], publicImages: boolean) {
  const user = await api.session()
  if (!user) throw new ApiError('errSession')
  for (const item of files) {
    const file = item.file
    const isImage = file.type.startsWith('image/')
    const allowed = isImage
      ? ['image/jpeg', 'image/png', 'image/webp'].includes(file.type) && file.size <= 8 * 1024 * 1024
      : ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'].includes(file.type) && file.size <= 12 * 1024 * 1024
    if (!allowed) throw new ApiError('errTooLarge')
    const bucket = isImage && item.publicImage && publicImages ? 'nota-public-asset-images' : 'nota-private-asset-files'
    const kind = isImage ? 'image' : 'document'
    const safeName = file.name.normalize('NFKC').replace(/[^a-zA-Z0-9._-]/g, '_').slice(-100) || 'file'
    const path = `${notaId}/${crypto.randomUUID()}-${safeName}`
    await api.upload(bucket, path, file)
    await api.rest('asset_attachments', { method: 'POST', prefer: 'return=minimal', body: {
      asset_id: assetId, bucket_id: bucket, object_path: path, file_name: file.name.slice(0, 255),
      content_type: file.type, size_bytes: file.size, kind, is_public: bucket === 'nota-public-asset-images', created_by: user.user_id,
    } })
  }
}

function ErrorNotice({ error }: { error: Key }) {
  const { t } = useI18n()
  return <Notice tone="error">{t(error)}</Notice>
}

export function Assets() {
  const { t, locale, date } = useI18n()
  const [rows, setRows] = useState<AssetRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<Key | null>(null)
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('all')

  const load = useCallback(async () => {
    setLoading(true); setError(null)
    try {
      if (!(await api.session())) return navigate('/login', true)
      const data = await api.rest('assets?select=id,nota_id,name,brand,model,status,is_public,created_at,asset_categories(key,name_en,name_ar)&order=created_at.desc')
      setRows(data as AssetRow[])
    } catch (x) { setError(x instanceof ApiError ? x.key : 'errGeneric') }
    finally { setLoading(false) }
  }, [])
  useEffect(() => { void load() }, [load])

  const visible = useMemo(() => rows.filter((asset) => {
    const cat = Array.isArray(asset.asset_categories) ? asset.asset_categories[0] : asset.asset_categories
    const matchesCategory = category === 'all' || cat?.key === category
    const haystack = `${asset.name} ${asset.nota_id} ${asset.brand ?? ''} ${asset.model ?? ''}`.toLocaleLowerCase()
    return matchesCategory && haystack.includes(search.toLocaleLowerCase().trim())
  }), [rows, search, category])
  const categories = useMemo(() => {
    const map = new Map<string, Category>()
    rows.forEach((r) => {
      const c = Array.isArray(r.asset_categories) ? r.asset_categories[0] : r.asset_categories
      if (c) map.set(c.key, c)
    })
    return [...map.values()]
  }, [rows])

  return (
    <Workspace title={t('assetsTitle')} subtitle={t('assetsSubtitle')}
      actions={<Link to="/assets/new" className={primary}>{t('addAsset')}</Link>}>
      <div className="mb-5 flex flex-col gap-3 sm:flex-row">
        <input className={`${field} min-w-0 flex-1`} value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('searchAssets')} aria-label={t('searchAssets')} />
        <Select className={`${field} sm:w-56`} value={category} onChange={(e) => setCategory(e.target.value)} aria-label={t('assetCategory')}>
          <option value="all">{t('filterAll')}</option>
          {categories.map((c) => <option key={c.key} value={c.key}>{locale === 'ar' ? c.name_ar : c.name_en}</option>)}
        </Select>
      </div>
      {error && <div className="mb-4"><ErrorNotice error={error} /></div>}
      {loading ? <div className="rounded-2xl border border-deep/10 bg-white p-8 text-center text-forest/60" role="status">{t('loading')}</div>
        : visible.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-deep/25 bg-white px-6 py-14 text-center">
            <div className="mx-auto mb-4 grid size-14 place-items-center rounded-2xl bg-cream text-2xl text-deep" aria-hidden="true">＋</div>
            <h2 className="text-xl font-semibold text-deep">{rows.length === 0 ? t('noAssets') : t('notFound')}</h2>
            <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-forest/65">{t('noAssetsHint')}</p>
            {rows.length === 0 && <Link to="/assets/new" className={`${primary} mt-6`}>{t('addAsset')}</Link>}
          </div>
        ) : (
          <>
            <div className="mb-3 flex items-center justify-between text-sm text-forest/60"><span>{rows.length} {t('assetCount')}</span><button type="button" onClick={() => void load()} className="font-semibold text-deep underline">{t('retry')}</button></div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {visible.map((asset) => (
                <Link key={asset.id} to={`/assets/${asset.id}`} className="group rounded-2xl border border-deep/10 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-emerald/60 hover:shadow-md">
                  <div className="mb-4 flex items-start justify-between gap-3">
                    <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-cream text-xl text-deep" aria-hidden="true">◇</span>
                    <span className={`rounded-full px-3 py-1 text-xs font-semibold ${asset.status === 'active' ? 'bg-emerald/10 text-deep' : 'bg-forest/10 text-forest/60'}`}>{t(asset.status as Key)}</span>
                  </div>
                  <p className="text-xs font-semibold tracking-wide text-emerald"><bdi dir="ltr">{asset.nota_id}</bdi></p>
                  <h2 className="mt-1 truncate text-lg font-semibold text-deep group-hover:text-emerald">{asset.name}</h2>
                  <p className="mt-1 text-sm text-forest/60">{categoryName(asset.asset_categories, locale)}</p>
                  <p className="mt-4 border-t border-deep/10 pt-3 text-xs text-forest/50">{[asset.brand, asset.model].filter(Boolean).join(' · ') || date(asset.created_at)}</p>
                  <p className="mt-2 text-xs font-medium text-forest/55">{asset.is_public ? t('publicPassport') : t('notPublic')}</p>
                </Link>
              ))}
            </div>
          </>
        )}
    </Workspace>
  )
}

export function AssetNew() {
  const { t, locale } = useI18n()
  const [categories, setCategories] = useState<Category[]>([])
  const [organisations, setOrganisations] = useState<OrganisationOption[]>([])
  const [organisationId, setOrganisationId] = useState('personal')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<Key | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Errors>({})
  const [isPublic, setIsPublic] = useState(false)
  const [selectedCategory, setSelectedCategory] = useState('')
  const [created, setCreated] = useState<CreatedAsset | null>(null)
  const [qrImage, setQrImage] = useState('')
  const [fileWarning, setFileWarning] = useState(false)

  useEffect(() => {
    let alive = true
    void (async () => {
      try {
        if (!(await api.session())) return navigate('/login', true)
        const [data, memberships] = await Promise.all([
          api.rest('asset_categories?select=key,name_en,name_ar&order=sort_order.asc'),
          api.rest(`organization_members?user_id=eq.${encodeURIComponent((await api.session())!.user_id)}&select=organization_id,role,organizations(name)`),
        ])
        if (alive) { setCategories(data as Category[]); setOrganisations((memberships as OrganisationOption[]).filter((m) => m.role === 'owner' || m.role === 'admin')) }
      } catch (x) { if (alive) setError(x instanceof ApiError ? x.key : 'errGeneric') }
      finally { if (alive) setLoading(false) }
    })()
    return () => { alive = false }
  }, [])

  useEffect(() => {
    if (!created) { setQrImage(''); return }
    const url = absoluteHref(`/p/${encodeURIComponent(created.qr_token)}`)
    void QRCode.toDataURL(url, { width: 320, margin: 2, color: { dark: '#101C18', light: '#FFFFFF' }, errorCorrectionLevel: 'M' })
      .then(setQrImage).catch(() => setError('errGeneric'))
  }, [created])


  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true); setError(null); setFieldErrors({}); setFileWarning(false)
    const form = event.currentTarget
    const data = new FormData(form)
    const selectedFiles = [
      ...Array.from((form.elements.namedItem('images') as HTMLInputElement)?.files ?? []).map((file) => ({ file, publicImage: true })),
      ...Array.from((form.elements.namedItem('documents') as HTMLInputElement)?.files ?? []).map((file) => ({ file, publicImage: false })),
    ]
    const purchaseDateInput = String(data.get('purchase_date') ?? '')
    const normalizedPurchaseDate = isoDate(purchaseDateInput)
    if (purchaseDateInput.trim() && !normalizedPurchaseDate) { setFieldErrors({ purchase_date: 'dateFormatHint' }); setBusy(false); return }
    const parsed = check(assetSchema, {
      category_key: String(data.get('category_key') ?? ''), name: String(data.get('name') ?? ''),
      brand: String(data.get('brand') ?? ''), model: String(data.get('model') ?? ''),
      serial_number: String(data.get('serial_number') ?? ''), purchase_date: isoDate(String(data.get('purchase_date') ?? '')),
      description: String(data.get('description') ?? ''), is_public: isPublic,
    })
    if (!parsed.data) { setFieldErrors(parsed.errors); setBusy(false); return }
    try {
      const result = await api.rpc('register_asset', {
        p_category_key: parsed.data.category_key, p_name: parsed.data.name, p_brand: parsed.data.brand,
        p_model: parsed.data.model, p_serial_number: parsed.data.serial_number,
        p_purchase_date: parsed.data.purchase_date, p_description: parsed.data.description,
        p_is_public: parsed.data.is_public, p_organization_id: organisationId === 'personal' ? null : organisationId,
      }) as CreatedAsset
      try { await uploadFilesToAsset(result.asset_id, result.nota_id, selectedFiles, parsed.data.is_public) }
      catch (x) { setFileWarning(true); if (x instanceof ApiError && x.key === 'errTooLarge') setError('errTooLarge') }
      setCreated(result)
    } catch (x) { setError(x instanceof ApiError ? x.key : 'errGeneric') }
    finally { setBusy(false) }
  }

  const passportUrl = created ? absoluteHref(`/p/${encodeURIComponent(created.qr_token)}`) : ''
  const categoryLabel = (c: Category) => locale === 'ar' ? c.name_ar : c.name_en

  return (
    <Workspace title={created ? t('assetCreated') : t('addAsset')} subtitle={created ? t('qrWarning') : t('assetsSubtitle')}>
      {created ? (
        <div className="mx-auto max-w-2xl rounded-3xl border border-deep/10 bg-white p-6 shadow-sm sm:p-9">
          <div className="mb-5 flex items-center gap-3"><span className="grid size-11 place-items-center rounded-full bg-emerald/15 text-2xl text-deep">✓</span><div><h2 className="text-xl font-semibold text-deep">{t('assetCreated')}</h2><p className="text-sm text-forest/60">{t('assetId')}: <strong><bdi dir="ltr">{created.nota_id}</bdi></strong></p></div></div>
          {fileWarning && <div className="mb-4"><Notice tone="error">{t('uploadPartialError')}</Notice></div>}
          {error && <div className="mb-4"><Notice tone="error">{t(error)}</Notice></div>}
          <div className="grid gap-7 sm:grid-cols-[1fr_220px] sm:items-center">
            <div><p className="text-sm font-semibold text-deep">{t('qrCode')}</p><p className="mt-2 text-sm leading-6 text-forest/65">{t('qrWarning')}</p><div className="mt-5 flex flex-wrap gap-2"><button type="button" className={secondary} onClick={() => void navigator.clipboard?.writeText(passportUrl)}>{t('copyLink')}</button>{qrImage && <a className={primary} href={qrImage} download={`${created.nota_id}-qr.png`}>{t('downloadQr')}</a>}</div></div>
            <div className="rounded-2xl border border-deep/10 bg-cream p-3">{qrImage ? <img src={qrImage} alt={t('qrCode')} className="mx-auto aspect-square w-full" /> : <div className="grid aspect-square place-items-center text-sm text-forest/50">{t('loading')}</div>}</div>
          </div>
          <div className="mt-7 flex flex-wrap gap-3"><Link to={`/assets/${created.asset_id}`} className={primary}>{t('assetDetails')}</Link><Link to="/assets" className={secondary}>{t('backAssets')}</Link></div>
        </div>
      ) : (
        <form onSubmit={submit} className="max-w-3xl rounded-3xl border border-deep/10 bg-white p-5 shadow-sm sm:p-8" noValidate>
          {error && <div className="mb-5"><ErrorNotice error={error} /></div>}
          {loading ? <p role="status">{t('loading')}</p> : (
            <div className="grid gap-5 sm:grid-cols-2">
              {organisations.length > 0 && <label className="block sm:col-span-2"><span className="mb-1.5 block text-sm font-semibold">{t('assetOwnership')}</span><Select className={field} value={organisationId} onChange={(e) => setOrganisationId(e.target.value)}><option value="personal">{t('personalOwnership')}</option>{organisations.map((org) => { const info = Array.isArray(org.organizations) ? org.organizations[0] : org.organizations; return <option key={org.organization_id} value={org.organization_id}>{info?.name ?? t('organisationOwnership')}</option> })}</Select></label>}
              <label className="block sm:col-span-2"><span className="mb-1.5 block text-sm font-semibold">{t('assetCategory')}</span><Select name="category_key" className={field} required value={selectedCategory} onChange={(e) => setSelectedCategory(e.target.value)}><option value="" disabled>—</option>{categories.map((c) => <option key={c.key} value={c.key}>{categoryLabel(c)}</option>)}</Select>{fieldErrors.category_key && <span className="mt-1 block text-sm text-danger">{t(fieldErrors.category_key)}</span>}</label>
              <Field name="name" label="assetName" error={fieldErrors.name} maxLength={120} />
              <Field name="brand" label="assetBrand" error={fieldErrors.brand} maxLength={100} />
              <Field name="model" label="assetModel" error={fieldErrors.model} maxLength={100} />
              <Field name="serial_number" label="assetSerial" hint={selectedCategory === 'vehicles' ? 'serialHintVehicle' : ['electronics','appliances'].includes(selectedCategory) ? 'serialHintProduct' : ['industrial_equipment','machinery'].includes(selectedCategory) ? 'serialHintEquipment' : 'serialHintGeneral'} error={fieldErrors.serial_number} maxLength={120} />
              <Field name="purchase_date" label="purchaseDate" type="text" dir="ltr" data-date-format="dmy" inputMode="numeric" placeholder="DD/MM/YYYY" maxLength={10} style={{ direction: "ltr", textAlign: "left", unicodeBidi: "isolate", fontVariantNumeric: "tabular-nums" }} defaultValue="" error={fieldErrors.purchase_date} />
              <label className="block sm:col-span-2"><span className="mb-1.5 block text-sm font-semibold">{t('assetDescription')}</span><textarea name="description" className={`${field} min-h-28 py-3`} maxLength={2000} /></label>
              <div className="sm:col-span-2"><FileField name="images" label="uploadImages" accept="image/jpeg,image/png,image/webp" multiple hint="uploadHint" /></div>
              <div className="sm:col-span-2"><FileField name="documents" label="uploadDocuments" accept="application/pdf,image/jpeg,image/png,image/webp" multiple hint="privateDocumentsHint" /></div>
              <fieldset className="rounded-2xl border border-deep/15 bg-cream/65 p-4 sm:col-span-2">
                <label className="flex cursor-pointer items-start gap-3"><input type="checkbox" checked={isPublic} onChange={(e) => setIsPublic(e.target.checked)} className="mt-1 size-4 accent-emerald" /><span><strong className="block text-sm text-deep">{isPublic ? t('publicPassport') : t('privatePassport')}</strong><span className="mt-1 block text-sm leading-6 text-forest/65">{isPublic ? t('publicPassportHint') : t('privatePassportHint')}{isPublic && <span className="mt-2 block text-xs font-semibold text-deep">{t('publicPhotoWarning')}</span>}</span></span></label>
              </fieldset>
              {error && <div className="sm:col-span-2"><ErrorNotice error={error} /></div>}
              <div className="flex flex-wrap gap-3 sm:col-span-2"><Button type="submit" disabled={busy || categories.length === 0}>{busy ? t('saving') : t('createAsset')}</Button><Link to="/assets" className={secondary}>{t('back')}</Link></div>
            </div>
          )}
        </form>
      )}
    </Workspace>
  )
}

export function AssetDetail({ id }: { id: string }) {
  const { t, locale, date } = useI18n()
  const [asset, setAsset] = useState<AssetRow & { serial_number?: string; description?: string | null; purchase_date?: string | null } | null>(null)
  const [events, setEvents] = useState<{ id: number; event_type: string; created_at: string }[]>([])
  const [files, setFiles] = useState<{ id: string; file_name: string; kind: string; href: string }[]>([])
  const [qr, setQr] = useState<{ url: string; image: string } | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [confirmArchive, setConfirmArchive] = useState(false)
  const [error, setError] = useState<Key | null>(null)
  const [notice, setNotice] = useState<Key | null>(null)
  const [fileBusy, setFileBusy] = useState(false)
  const [canManage, setCanManage] = useState(false)
  const [providerOptions, setProviderOptions] = useState<ProviderOption[]>([])
  const [providerAuthorizations, setProviderAuthorizations] = useState<ProviderAuthorization[]>([])
  const [selectedProvider, setSelectedProvider] = useState('')
  const [providerExpiry, setProviderExpiry] = useState('')
  const [allowPublicSummary, setAllowPublicSummary] = useState(false)
  const [serviceRecords, setServiceRecords] = useState<ServiceRecord[]>([])
  const [serviceAmendments, setServiceAmendments] = useState<ServiceRecordAmendment[]>([])

  const load = useCallback(async () => {
    setLoading(true); setError(null)
    try {
      if (!(await api.session())) return navigate('/login', true)
      const currentSession = await api.session()
      if (!currentSession) return navigate('/login', true)
      const [assets, timeline, attachments, owners, memberships, serviceRows] = await Promise.all([
        api.rest(`assets?id=eq.${encodeURIComponent(id)}&select=id,nota_id,name,brand,model,serial_number,purchase_date,description,status,is_public,created_at,asset_categories(key,name_en,name_ar)`),
        api.rest(`asset_events?asset_id=eq.${encodeURIComponent(id)}&select=id,event_type,created_at&order=created_at.desc`),
        api.rest(`asset_attachments?asset_id=eq.${encodeURIComponent(id)}&select=id,bucket_id,object_path,file_name,kind,is_public&order=created_at.desc`),
        api.rest(`asset_owners?asset_id=eq.${encodeURIComponent(id)}&ended_at=is.null&select=owner_user_id,organization_id`),
        api.rest(`organization_members?user_id=eq.${encodeURIComponent(currentSession.user_id)}&select=organization_id,role`),
        api.rest(`service_records?asset_id=eq.${encodeURIComponent(id)}&select=id,service_type,service_date,description,provider_name_snapshot,provider_verified_at_creation,public_summary,is_public,created_at&order=service_date.desc,created_at.desc`),
      ])
      if (!assets[0]) throw new ApiError('assetNotFound')
      setAsset(assets[0] as AssetRow & { serial_number?: string; description?: string | null; purchase_date?: string | null })
      const currentOwner = owners[0]
      const orgManager = currentOwner?.organization_id && memberships.some((m: any) => m.organization_id === currentOwner.organization_id && (m.role === 'owner' || m.role === 'admin'))
      const mayManage = currentOwner?.owner_user_id === currentSession.user_id || Boolean(orgManager)
      setCanManage(mayManage)
      const records = serviceRows as ServiceRecord[]
      setServiceRecords(records)
      const recordIds = records.map((record) => record.id)
      const amendments = recordIds.length
        ? await api.rest(`service_record_amendments?service_record_id=in.(${recordIds.join(',')})&select=id,service_record_id,reason,correction,created_at&order=created_at.asc`)
        : []
      setServiceAmendments(amendments as ServiceRecordAmendment[])
      if (mayManage) {
        const [providerRows, authorizationRows] = await Promise.all([
          api.rpc('list_verified_providers') as Promise<ProviderOption[]>,
          api.rest(`provider_asset_authorizations?asset_id=eq.${encodeURIComponent(id)}&select=id,provider_id,expires_at,revoked_at,scopes&order=granted_at.desc`),
        ])
        setProviderOptions(providerRows)
        setProviderAuthorizations(authorizationRows as ProviderAuthorization[])
      }
      setEvents(timeline)
      const withLinks = await Promise.all(attachments.map(async (item: any) => ({
        id: item.id, file_name: item.file_name, kind: item.kind,
        href: item.bucket_id === 'nota-public-asset-images'
          ? api.publicStorageUrl(item.bucket_id, item.object_path)
          : await api.createSignedUrl(item.bucket_id, item.object_path, 300),
      })))
      setFiles(withLinks)
    } catch (x) { setError(x instanceof ApiError ? x.key : 'errGeneric') }
    finally { setLoading(false) }
  }, [id])
  useEffect(() => { void load() }, [load])

  useEffect(() => {
    if (!qr) return
    void QRCode.toDataURL(qr.url, { width: 280, margin: 2, color: { dark: '#101C18', light: '#FFFFFF' } }).then((image) => setQr((current) => current?.url === qr.url ? { ...current, image } : current))
  }, [qr?.url])

  async function rotateQr() {
    setBusy(true); setError(null); setNotice(null)
    try {
      const token = await api.rpc('rotate_asset_qr', { p_asset_id: id }) as string
      setQr({ url: absoluteHref(`/p/${encodeURIComponent(token)}`), image: '' })
      setNotice('qrRotateDone')
    } catch (x) { setError(x instanceof ApiError ? x.key : 'errGeneric') }
    finally { setBusy(false) }
  }
  async function grantProviderAccess() {
    if (!selectedProvider) return
    setBusy(true); setError(null)
    try {
      await api.rpc('grant_provider_asset_access', {
        p_asset_id: id, p_provider_id: selectedProvider,
        p_expires_at: providerExpiry ? new Date(providerExpiry).toISOString() : null,
        p_scopes: allowPublicSummary
          ? ['service_record_create','service_record_public_summary']
          : ['service_record_create'],
      })
      setNotice('providerAccessGranted'); setAllowPublicSummary(false); await load()
    } catch (x) { setError(x instanceof ApiError ? x.key : 'errGeneric') }
    finally { setBusy(false) }
  }
  async function revokeProviderAccess(authorizationId: string) {
    setBusy(true); setError(null)
    try {
      await api.rpc('revoke_provider_asset_access', { p_authorization_id: authorizationId })
      setNotice('providerAccessRevoked'); await load()
    } catch (x) { setError(x instanceof ApiError ? x.key : 'errGeneric') }
    finally { setBusy(false) }
  }
  async function archive() {
    setBusy(true); setError(null)
    try { await api.rpc('archive_asset', { p_asset_id: id }); setConfirmArchive(false); await load() }
    catch (x) { setError(x instanceof ApiError ? x.key : 'errGeneric') }
    finally { setBusy(false) }
  }
  async function addFiles(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!asset) return
    const form = event.currentTarget
    const filesToAdd = Array.from((form.elements.namedItem('moreFiles') as HTMLInputElement)?.files ?? [])
    if (!filesToAdd.length) return
    setFileBusy(true); setError(null); setNotice(null)
    try {
      await uploadFilesToAsset(id, asset.nota_id, filesToAdd.map((file) => ({ file, publicImage: false })), false)
      setNotice('assetUpdated')
      form.reset()
      await load()
    } catch (x) { setError(x instanceof ApiError ? x.key : 'errGeneric') }
    finally { setFileBusy(false) }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!asset) return
    setBusy(true); setError(null); setNotice(null)
    const form = new FormData(event.currentTarget)
    const purchaseDateInput = String(form.get('purchase_date') ?? '')
    const normalizedPurchaseDate = isoDate(purchaseDateInput)
    if (purchaseDateInput.trim() && !normalizedPurchaseDate) { setError('dateFormatHint'); setBusy(false); return }
    const body = {
      name: String(form.get('name') ?? '').trim(), brand: String(form.get('brand') ?? '').trim() || null,
      model: String(form.get('model') ?? '').trim() || null,
      serial_number: String(form.get('serial_number') ?? '').trim() || null,
      purchase_date: isoDate(String(form.get('purchase_date') ?? '')) || null,
      description: String(form.get('description') ?? '').trim() || null,
    }
    if (!body.name || body.name.length > 120) { setError('errRequired'); setBusy(false); return }
    try {
      await api.rest(`assets?id=eq.${encodeURIComponent(id)}`, { method: 'PATCH', body, prefer: 'return=minimal' })
      setNotice('assetUpdated'); await load()
    } catch (x) { setError(x instanceof ApiError ? x.key : 'errGeneric') }
    finally { setBusy(false) }
  }

  const cat = asset ? (Array.isArray(asset.asset_categories) ? asset.asset_categories[0] : asset.asset_categories) : null

  return (
    <Workspace title={asset?.name ?? t('assetDetails')} subtitle={asset ? `${asset.nota_id} · ${cat ? (locale === 'ar' ? cat.name_ar : cat.name_en) : ''}` : undefined}
      actions={<Link to="/assets" className={secondary}>{t('backAssets')}</Link>}>
      {loading ? <div className="rounded-2xl bg-white p-8 text-center" role="status">{t('loading')}</div> : error && !asset ? <ErrorNotice error={error} /> : asset ? (
        <div className="grid items-start gap-5 lg:grid-cols-[1.3fr_.7fr]">
          <section className="rounded-2xl border border-deep/10 bg-white p-5 sm:p-7">
            <div className="mb-6 flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-semibold tracking-wider text-emerald">{asset.nota_id}</p><h2 className="mt-1 text-xl font-semibold text-deep">{t('assetDetails')}</h2><p className="mt-1 text-sm text-forest/55">{t('registeredOn')} {date(asset.created_at)}</p></div><span className="rounded-full bg-emerald/10 px-3 py-1.5 text-xs font-semibold text-deep">{t(asset.status as Key)}</span></div>
            {error && <div className="mb-4"><ErrorNotice error={error} /></div>}{notice && <div className="mb-4"><Notice>{t(notice)}</Notice></div>}
            {canManage ? <form onSubmit={save} className="grid gap-4 sm:grid-cols-2">
              <Field name="name" label="assetName" defaultValue={asset.name} maxLength={120} />
              <Field name="brand" label="assetBrand" defaultValue={asset.brand ?? ''} maxLength={100} />
              <Field name="model" label="assetModel" defaultValue={asset.model ?? ''} maxLength={100} />
              <Field name="serial_number" label="assetSerial" defaultValue={asset.serial_number ?? ''} maxLength={120} />
              <Field name="purchase_date" label="purchaseDate" type="text" dir="ltr" data-date-format="dmy" inputMode="numeric" placeholder="DD/MM/YYYY" maxLength={10} style={{ direction: "ltr", textAlign: "left", unicodeBidi: "isolate", fontVariantNumeric: "tabular-nums" }} defaultValue={displayDate(asset.purchase_date)} />
              <label className="sm:col-span-2"><span className="mb-1.5 block text-sm font-semibold">{t('assetDescription')}</span><textarea name="description" defaultValue={asset.description ?? ''} maxLength={2000} className={`${field} min-h-24 py-3`} /></label>
              <div className="sm:col-span-2"><Button type="submit" disabled={busy}>{busy ? t('saving') : t('save')}</Button></div>
            </form> : <div className="rounded-xl bg-cream p-4 text-sm text-forest/60">{t('readOnlyAccess')}</div>}
            <div className="mt-8 border-t border-deep/10 pt-6"><h3 className="font-semibold text-deep">{t('filesTitle')}</h3>{canManage && <form onSubmit={addFiles} className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-end"><div className="min-w-0 flex-1"><FileField name="moreFiles" label="addFiles" accept="application/pdf,image/jpeg,image/png,image/webp" multiple hint="uploadHint" /></div><Button type="submit" disabled={fileBusy}>{fileBusy ? t('saving') : t('addFiles')}</Button></form>}{files.length ? <ul className="mt-3 space-y-2">{files.map((file) => <li key={file.id} className="flex items-center justify-between gap-3 rounded-xl bg-cream p-3 text-sm"><span className="min-w-0 truncate">{file.file_name}</span><a href={file.href} target="_blank" rel="noreferrer" className="shrink-0 font-semibold text-deep underline">{t('openFile')}</a></li>)}</ul> : <p className="mt-2 text-sm text-forest/55">—</p>}</div>
            <div className="mt-8 border-t border-deep/10 pt-6"><h3 className="font-semibold text-deep">{t('serviceHistoryTitle')}</h3>{serviceRecords.length ? <ol className="mt-4 space-y-4">{serviceRecords.map((record) => <li key={record.id} className="rounded-xl bg-cream/70 p-4"><div className="flex flex-wrap items-center justify-between gap-2"><h4 className="font-semibold text-deep">{record.service_type}</h4><span className="text-xs text-forest/55">{record.is_public ? t('publicServiceRecord') : t('privateServiceRecord')}</span></div><p className="mt-1 text-xs text-forest/55"><bdi>{record.provider_name_snapshot}</bdi> · <bdi dir="ltr">{record.service_date}</bdi></p><p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-forest/75">{record.description}</p>{record.public_summary && <p className="mt-2 rounded-lg border border-deep/10 bg-white/70 p-3 text-sm leading-6 text-forest/70">{record.public_summary}</p>}{serviceAmendments.filter((amendment) => amendment.service_record_id === record.id).length > 0 && <div className="mt-4 border-t border-deep/10 pt-3"><p className="text-xs font-semibold text-deep">{t('correctionsTitle')}</p><ol className="mt-2 space-y-3">{serviceAmendments.filter((amendment) => amendment.service_record_id === record.id).map((amendment) => <li key={amendment.id} className="border-s-2 border-champagne ps-3"><p className="text-xs text-forest/55">{date(amendment.created_at)}</p><p className="mt-1 text-sm font-medium text-deep">{amendment.reason}</p>{amendment.correction.description && <p className="mt-1 whitespace-pre-wrap text-sm text-forest/70">{amendment.correction.description}</p>}{amendment.correction.public_summary && <p className="mt-1 text-sm text-forest/60">{amendment.correction.public_summary}</p>}</li>)}</ol></div>}</li>)}</ol> : <p className="mt-2 text-sm text-forest/55">{t('noServiceRecords')}</p>}</div>
            <div className="mt-8 border-t border-deep/10 pt-6"><h3 className="font-semibold text-deep">{t('assetStatus')}</h3><p className="mt-2 text-sm text-forest/65">{asset.is_public ? t('publicPassportHint') : t('privatePassportHint')}</p>{canManage && asset.status === 'active' && !confirmArchive && <button type="button" className="mt-4 rounded-lg border border-danger/40 px-4 py-2 text-sm font-semibold text-danger" onClick={() => setConfirmArchive(true)}>{t('archiveAsset')}</button>}{canManage && confirmArchive && <div className="mt-4 rounded-xl border border-danger/25 bg-danger/5 p-4"><p className="text-sm leading-6 text-danger">{t('archiveConfirm')}</p><div className="mt-3 flex gap-2"><button type="button" disabled={busy} onClick={() => void archive()} className="rounded-lg bg-danger px-4 py-2 text-sm font-semibold text-white">{busy ? t('saving') : t('archiveAsset')}</button><button type="button" onClick={() => setConfirmArchive(false)} className={secondary}>{t('back')}</button></div></div>}</div>
          </section>
          <aside className="space-y-5">
            <div className="rounded-2xl border border-deep/10 bg-white p-5"><h3 className="font-semibold text-deep">{t('qrCode')}</h3><p className="mt-2 text-sm leading-6 text-forest/60">{t('qrRotateHint')}</p>{qr?.image && <div className="mx-auto mt-4 max-w-52 rounded-xl border border-deep/10 p-2"><img src={qr.image} alt={t('qrCode')} className="w-full" /></div>}{canManage && <button type="button" disabled={busy || asset.status !== 'active'} onClick={() => void rotateQr()} className={`${primary} mt-4 w-full`}>{busy ? t('saving') : t('qrRotate')}</button>}{qr?.image && <a href={qr.image} download={`${asset.nota_id}-qr.png`} className={`${secondary} mt-2 w-full`}>{t('downloadQr')}</a>}{qr?.url && <button type="button" className={`${secondary} mt-2 w-full`} onClick={() => void navigator.clipboard?.writeText(qr.url)}>{t('copyLink')}</button>}</div>
                        {canManage && <div className="rounded-2xl border border-deep/10 bg-white p-5">
              <h3 className="font-semibold text-deep">{t('providerAssetAccess')}</h3>
              <p className="mt-2 text-sm leading-6 text-forest/60">{t('providerAssetAccessHint')}</p>
              {providerOptions.length ? <div className="mt-4 flex flex-col gap-2">
                <Select className={field} value={selectedProvider} onChange={e => setSelectedProvider(e.target.value)} aria-label={t('selectVerifiedProvider')}>
                  <option value="">{t('selectVerifiedProvider')}</option>
                  {providerOptions.map(p => <option key={p.provider_id} value={p.provider_id}>{p.display_name} · {t(p.kind as Key)}</option>)}
                </Select>
                <label className="block text-sm font-semibold">{t('optionalExpiry')}<input type="datetime-local" lang="en-GB" dir="ltr" className={field+' mt-1.5'} value={providerExpiry} onChange={e => setProviderExpiry(e.target.value)}/></label>
                <label className="flex items-start gap-3 rounded-xl bg-cream p-3 text-sm">
                  <input type="checkbox" checked={allowPublicSummary} onChange={e => setAllowPublicSummary(e.target.checked)} className="mt-1 size-4 accent-deep"/>
                  <span>{t('allowPublicServiceSummary')}</span>
                </label>
                {providerAuthorizations.some(a => a.provider_id === selectedProvider && !a.revoked_at) && <p className="text-xs text-forest/60">{t('providerAlreadyAuthorized')}</p>}
                <Button type="button" disabled={busy || !selectedProvider || providerAuthorizations.some(a => a.provider_id === selectedProvider && !a.revoked_at)} onClick={() => void grantProviderAccess()}>{t('grantProviderAccess')}</Button>
              </div> : <p className="mt-3 text-sm text-forest/60">{t('noVerifiedProviders')}</p>}
              {providerAuthorizations.filter(a => !a.revoked_at).length > 0 && <ul className="mt-4 divide-y divide-deep/10">
                {providerAuthorizations.filter(a => !a.revoked_at).map(a => {
                  const provider = providerOptions.find(p => p.provider_id === a.provider_id)
                  return <li key={a.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                    <span className="min-w-0"><b className="block truncate">{provider?.display_name ?? t('verifiedProvider')}</b><span className="text-xs text-forest/55">{t('activeAuthorization')}{a.scopes?.includes('service_record_public_summary') ? ' · '+t('publicSummaryPermission') : ''}</span></span>
                    <button type="button" disabled={busy} onClick={() => void revokeProviderAccess(a.id)} className="shrink-0 font-semibold text-danger underline">{t('revokeAccess')}</button>
                  </li>
                })}
              </ul>}
            </div>}
            <div className="rounded-2xl border border-deep/10 bg-white p-5"><h3 className="font-semibold text-deep">{t('updated')}</h3><ol className="mt-4 space-y-3">{events.map((event) => <li key={event.id} className="border-s-2 border-emerald ps-3"><p className="text-sm font-medium text-forest">{event.event_type === 'asset_registered' ? t('assetCreated') : event.event_type === 'asset_archived' ? t('archived') : event.event_type === 'qr_rotated' ? t('qrRotateDone') : t('assetUpdated')}</p><time className="text-xs text-forest/50">{date(event.created_at)}</time></li>)}</ol></div>
          </aside>
        </div>
      ) : null}
    </Workspace>
  )
}

export function PublicPassport({ token }: { token: string }) {
  const { t, locale, date } = useI18n()
  const [passport, setPassport] = useState<Passport | null>(null)
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    let alive = true
    void (async () => {
      try {
        const current = await api.session().catch(() => null)
        if (current) {
          try {
            const assetId = await api.rpc('get_accessible_asset_by_qr', { p_token: token }) as string | null
            if (alive && assetId) { navigate(`/assets/${encodeURIComponent(assetId)}`, true); return }
          } catch { /* A non-owner falls through to the public allow-list endpoint. */ }
        }
        const data = await api.rpcPublic('get_public_asset_passport', { p_token: token })
        if (alive) setPassport(data as Passport | null)
      } catch {
        if (alive) setPassport(null)
      } finally {
        if (alive) setLoading(false)
      }
    })()
    return () => { alive = false }
  }, [token])

  return (
    <div className="min-h-screen bg-cream">
      <header className="border-b border-deep/10"><div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-5 py-4"><Link to="/" aria-label="NOTA home"><strong className="text-xl font-bold tracking-tight text-deep">NOTA</strong></Link><span className="flex-1 text-center text-xs font-medium text-forest/55">{t('publicPassportTitle')}</span><LanguageSwitch /></div></header>
      <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        {loading ? <div className="rounded-2xl bg-white p-10 text-center" role="status">{t('loading')}</div> : !passport ? <div className="rounded-2xl border border-deep/10 bg-white p-8 text-center"><h1 className="text-2xl font-semibold text-deep">{t('publicAssetNotFound')}</h1><p className="mt-3 text-sm text-forest/55">{t('passportUnavailable')}</p><p className="mx-auto mt-3 max-w-xl text-sm leading-6 text-forest/65">{t('privateQrHelp')}</p><div className="mt-6 flex flex-wrap justify-center gap-3"><Link to="/login" className={primary}>{t('login')}</Link><Link to="/" className={secondary}>{t('home')}</Link></div></div> : (
          <article className="overflow-hidden rounded-3xl border border-deep/10 bg-white shadow-sm">
            <div className="bg-deep px-6 py-8 text-cream sm:px-9"><p className="text-xs font-semibold tracking-[.18em] text-champagne">{passport.nota_id}</p><h1 className="mt-2 text-3xl font-semibold">{passport.name}</h1><p className="mt-2 text-sm text-cream/65">{locale === 'ar' ? passport.category.name_ar : passport.category.name_en}</p></div>
            {passport.images.length > 0 && <div className="grid grid-cols-2 gap-1 bg-cream sm:grid-cols-3">{passport.images.map((img) => <img key={img.path} src={api.publicStorageUrl(img.bucket, img.path)} alt={passport.name} loading="lazy" className="aspect-square w-full object-cover" />)}</div>}
            <div className="grid gap-6 p-6 sm:grid-cols-2 sm:p-9"><div><p className="text-xs font-semibold uppercase tracking-wider text-forest/50">{t('assetBrand')}</p><p className="mt-1 font-semibold text-deep">{passport.brand || '—'}</p></div><div><p className="text-xs font-semibold uppercase tracking-wider text-forest/50">{t('assetModel')}</p><p className="mt-1 font-semibold text-deep">{passport.model || '—'}</p></div><div><p className="text-xs font-semibold uppercase tracking-wider text-forest/50">{t('registeredOn')}</p><p className="mt-1 font-semibold text-deep">{date(passport.registered_at)}</p></div><div><p className="text-xs font-semibold uppercase tracking-wider text-forest/50">{t('assetStatus')}</p><p className="mt-1 font-semibold text-deep">{t(passport.status as Key)}</p></div><div><p className="text-xs font-semibold uppercase tracking-wider text-forest/50">{t('ownershipStatus')}</p><p className="mt-1 font-semibold text-deep">{t(passport.ownership_status === 'current' ? 'currentOwnership' : 'ownershipUnavailable')}</p></div>{passport.description && <div className="sm:col-span-2"><p className="text-xs font-semibold uppercase tracking-wider text-forest/50">{t('assetDescription')}</p><p className="mt-1 whitespace-pre-wrap leading-7 text-forest/80">{passport.description}</p></div>}</div>
            <section className="border-t border-deep/10 px-6 py-5 sm:px-9"><h2 className="font-semibold text-deep">{t('serviceHistoryTitle')}</h2>{passport.service_history?.length ? <ol className="mt-4 space-y-4">{passport.service_history.map((record, index) => <li key={`${record.recorded_at}-${index}`} className="border-s-2 border-emerald ps-4"><div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold text-deep">{record.service_type}</h3>{record.provider_verified && <span className="rounded-full bg-emerald/10 px-2 py-1 text-xs font-semibold text-deep">{t('verifiedProvider')}</span>}</div><p className="mt-1 text-xs text-forest/55"><bdi>{record.provider_name}</bdi> · <bdi dir="ltr">{record.service_date}</bdi></p>{record.summary && <p className="mt-2 text-sm leading-6 text-forest/75">{record.summary}</p>}</li>)}</ol> : <p className="mt-2 text-sm text-forest/60">{t('noPublicServiceHistory')}</p>}</section><div className="border-t border-deep/10 bg-cream/70 px-6 py-5 sm:px-9"><p className="text-sm leading-6 text-forest/70">{t('publicRecordNotice')}</p><p className="mt-2 text-xs text-forest/50">{t('ownerPrivate')}</p></div>
          </article>
        )}
      </main>
      <footer className="py-8 text-center text-xs text-forest/50">NOTA · {t('tagline')}</footer>
    </div>
  )
}
