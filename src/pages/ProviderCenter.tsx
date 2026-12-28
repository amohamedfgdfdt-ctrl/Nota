import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useI18n } from '../i18n/index.tsx'
import type { Key } from '../i18n/en.ts'
import { api } from '../lib/api.ts'
import { ApiError } from '../lib/supabase.ts'
import { navigate } from '../lib/router.tsx'
import { Button, Field, FileField, Select, field, Notice } from '../components/ui.tsx'
import { Workspace } from '../components/Workspace.tsx'

type Provider = { id: string; status: string; display_name: string; kind: string }
type AuthorizedAsset = { authorization_id: string; asset_id: string; nota_id: string; asset_name: string; expires_at: string | null; scopes: string[] }
type ProviderRecord = { id: string; service_type: string; service_date: string; description: string; public_summary: string | null; created_at: string }
type ProviderPlan = { id: string; code: string; audience: string; name_en: string; name_ar: string; description_en: string; description_ar: string; price_amount: number | null; currency: string; billing_interval: string; features_en: string[]; features_ar: string[] }
type PlanRequest = { id: string; plan_id: string; status: string; created_at: string }
type Application = {
  id: string; legal_name: string; description: string; service_categories: string[]
  contact_email: string; contact_phone: string | null; service_region: string
  status: string; review_note: string | null; submitted_at: string | null
}

export function ProviderCenter() {
  const { t, locale } = useI18n()
  const [provider, setProvider] = useState<Provider | null>(null)
  const [application, setApplication] = useState<Application | null>(null)
  const [authorizedAssets, setAuthorizedAssets] = useState<AuthorizedAsset[]>([])
  const [selectedAssetId, setSelectedAssetId] = useState('')
  const [providerRecords, setProviderRecords] = useState<ProviderRecord[]>([])
  const [providerPlans, setProviderPlans] = useState<ProviderPlan[]>([])
  const [planRequests, setPlanRequests] = useState<PlanRequest[]>([])
  const [amendmentDone, setAmendmentDone] = useState(false)
  const [recordDone, setRecordDone] = useState(false)
  const [userId, setUserId] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<Key | null>(null)
  const [done, setDone] = useState(false)
  const [planRequestDone, setPlanRequestDone] = useState(false)

  const load = useCallback(async () => {
    setLoading(true); setError(null)
    try {
      const session = await api.session()
      if (!session) return navigate('/login', true)
      setUserId(session.user_id)
      const rows = await api.rest(`providers?owner_user_id=eq.${encodeURIComponent(session.user_id)}&select=id,status,display_name,kind`)
      const current = rows[0] as Provider | undefined
      setProvider(current ?? null)
      if (current) {
        const apps = await api.rest(`provider_applications?provider_id=eq.${encodeURIComponent(current.id)}&select=id,legal_name,description,service_categories,contact_email,contact_phone,service_region,status,review_note,submitted_at`)
        setApplication((apps[0] as Application | undefined) ?? null)
        if (current.status === 'verified') {
          const [sharedAssets, records, planRows, requestRows] = await Promise.all([
            api.rpc('list_my_authorized_assets') as Promise<AuthorizedAsset[]>,
            api.rest(`service_records?provider_id=eq.${encodeURIComponent(current.id)}&select=id,service_type,service_date,description,public_summary,created_at&order=service_date.desc`),
            api.rpcPublic('list_public_subscription_plans') as Promise<ProviderPlan[]>,
            api.rest(`provider_plan_requests?provider_id=eq.${encodeURIComponent(current.id)}&select=id,plan_id,status,created_at&order=created_at.desc&limit=10`),
          ])
          setAuthorizedAssets(sharedAssets)
          setSelectedAssetId(currentId => sharedAssets.some(item => item.asset_id === currentId) ? currentId : (sharedAssets[0]?.asset_id ?? ''))
          setProviderRecords(records as ProviderRecord[])
          setProviderPlans(planRows.filter(plan => plan.audience === 'provider' && plan.code === 'provider_pro'))
          setPlanRequests(requestRows as PlanRequest[])
        }
      }
    } catch (cause) { setError(cause instanceof ApiError ? cause.key : 'errGeneric') }
    finally { setLoading(false) }
  }, [])

  useEffect(() => { void load() }, [load])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    const categories = String(data.get('service_categories') ?? '').split(',').map(v => v.trim()).filter(Boolean)
    const file = (form.elements.namedItem('evidence') as HTMLInputElement)?.files?.[0]
    setBusy(true); setError(null); setDone(false)
    try {
      const applicationId = await api.rpc('submit_provider_application', {
        p_legal_name: String(data.get('legal_name') ?? ''),
        p_description: String(data.get('description') ?? ''),
        p_service_categories: categories,
        p_contact_email: String(data.get('contact_email') ?? ''),
        p_contact_phone: String(data.get('contact_phone') ?? ''),
        p_service_region: String(data.get('service_region') ?? ''),
      }) as string
      if (file) {
        if (!['application/pdf','image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 12 * 1024 * 1024) {
          throw new ApiError('errTooLarge')
        }
        const safeName = file.name.normalize('NFKC').replace(/[^a-zA-Z0-9._-]/g, '_').slice(-100) || 'evidence'
        const path = `${userId}/${crypto.randomUUID()}-${safeName}`
        await api.upload('nota-provider-evidence', path, file)
        await api.rpc('add_provider_application_evidence', {
          p_object_path: path, p_file_name: file.name.slice(0,255), p_content_type: file.type, p_size_bytes: file.size,
        })
      }
      setDone(true)
      await load()
    } catch (cause) { setError(cause instanceof ApiError ? cause.key : 'errGeneric') }
    finally { setBusy(false) }
  }

  async function requestProfessionalPlan() {
    const plan = providerPlans[0]
    if (!provider || !plan || !userId) return
    setBusy(true); setError(null); setPlanRequestDone(false)
    try {
      await api.rest('provider_plan_requests', {
        method: 'POST',
        body: { provider_id: provider.id, plan_id: plan.id, requested_by: userId, billing_interval: plan.billing_interval === 'yearly' ? 'yearly' : 'monthly', requested_price: plan.price_amount, currency: plan.currency },
      })
      setPlanRequestDone(true)
      await load()
    } catch (cause) { setError(cause instanceof ApiError ? cause.key : 'errGeneric') }
    finally { setBusy(false) }
  }
  async function submitServiceRecord(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    setBusy(true); setError(null); setRecordDone(false)
    try {
      await api.rpc('create_provider_service_record', {
        p_asset_id: String(data.get('asset_id') ?? ''),
        p_service_type: String(data.get('service_type') ?? ''),
        p_service_date: String(data.get('service_date') ?? ''),
        p_description: String(data.get('service_description') ?? ''),
        p_public_summary: String(data.get('public_summary') ?? '') || null,
        p_reference_code: String(data.get('reference_code') ?? '') || null,
        p_is_public: data.get('is_public') === 'on',
      })
      setRecordDone(true); form.reset(); await load()
    } catch (cause) { setError(cause instanceof ApiError ? cause.key : 'errGeneric') }
    finally { setBusy(false) }
  }

  async function submitAmendment(event: FormEvent<HTMLFormElement>, recordId: string) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    setBusy(true); setError(null); setAmendmentDone(false)
    try {
      await api.rpc('amend_provider_service_record', {
        p_service_record_id: recordId,
        p_reason: String(data.get('reason') ?? ''),
        p_correction: {
          description: String(data.get('corrected_description') ?? ''),
          public_summary: String(data.get('corrected_summary') ?? '') || null,
        },
      })
      setAmendmentDone(true); form.reset()
    } catch (cause) { setError(cause instanceof ApiError ? cause.key : 'errGeneric') }
    finally { setBusy(false) }
  }

  return (
    <Workspace title={t('providerCenterTitle')} subtitle={t('providerCenterSubtitle')}>
      {loading ? <div role="status" className="rounded-2xl bg-white p-8 text-center">{t('loading')}</div> : (
        <div className="mx-auto max-w-3xl space-y-5">
          {error && <Notice tone="error">{t(error)}</Notice>}
          {done && <Notice>{t('providerApplicationSent')}</Notice>}
          {!provider ? <Notice tone="error">{t('providerAccountRequired')}</Notice> : (
            <>
              <section className="rounded-2xl border border-deep/10 bg-white p-5 sm:p-7">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div><p className="text-xs text-forest/55">{t('providerAccount')}</p><h2 className="mt-1 text-xl font-semibold text-deep">{provider.display_name}</h2></div>
                  <span className="rounded-full bg-cream px-3 py-1.5 text-sm font-semibold text-deep">{t(provider.status as Key)}</span>
                </div>
                {application && <div className="mt-4 rounded-xl bg-cream p-4">
                  <p className="font-semibold text-deep">{t('applicationStatus')}: {t(application.status as Key)}</p>
                  {application.review_note && <p className="mt-2 text-sm leading-6 text-forest/70">{application.review_note}</p>}
                  {application.submitted_at && <p className="mt-2 text-xs text-forest/50">{t('submittedAt')}: <bdi dir="ltr">{new Date(application.submitted_at).toLocaleString()}</bdi></p>}
                </div>}
              </section>
              {provider.status === 'verified' && providerPlans.map(plan => {
                const latestRequest = planRequests.find(request => request.plan_id === plan.id)
                const priceLabel = plan.price_amount === 0 ? t('freePlan') : plan.price_amount == null ? t('pricePending') : new Intl.NumberFormat(locale === 'ar' ? 'ar-EG' : 'en-EG', { style: 'currency', currency: plan.currency, maximumFractionDigits: 0 }).format(plan.price_amount)
                return <section key={plan.id} className="rounded-2xl border border-emerald/25 bg-white p-5 sm:p-7">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div><p className="text-xs font-semibold text-emerald">{t('providerPlansEyebrow')}</p><h2 className="mt-1 text-xl font-semibold text-deep">{locale === 'ar' ? plan.name_ar : plan.name_en}</h2><p className="mt-2 text-sm leading-6 text-forest/65">{locale === 'ar' ? plan.description_ar : plan.description_en}</p></div>
                    <span className="rounded-xl bg-cream px-3 py-2 text-sm font-semibold text-deep">{priceLabel}</span>
                  </div>
                  {latestRequest ? <Notice>{t(latestRequest.status === 'pending' ? 'planRequestPending' : latestRequest.status === 'contacted' ? 'planRequestContacted' : 'planRequestClosed')}</Notice> : <div className="mt-4"><Button type="button" disabled={busy} onClick={() => void requestProfessionalPlan()}>{busy ? t('saving') : t('requestUpgrade')}</Button></div>}
                  {planRequestDone && <p className="mt-2 text-sm text-emerald">{t('planRequestSent')}</p>}
                  <p className="mt-3 text-xs leading-5 text-forest/55">{t('paymentsNotActiveBody')}</p>
                </section>
              })}
              {provider.status === 'verified' && (
                <section className="rounded-2xl border border-deep/10 bg-white p-5 sm:p-7">
                  <h2 className="text-xl font-semibold text-deep">{t('authorizedAssetsTitle')}</h2>
              {provider.status === 'verified' && (
                <section className="rounded-2xl border border-deep/10 bg-white p-5 sm:p-7">
                  <h2 className="text-xl font-semibold text-deep">{t('authorizedAssetsTitle')}</h2>
                  {authorizedAssets.length ? <ul className="mt-4 divide-y divide-deep/10">{authorizedAssets.map(item => <li key={item.authorization_id} className="py-3"><p className="font-semibold text-deep">{item.asset_name}</p><p className="mt-1 text-xs text-forest/60"><bdi dir="ltr">{item.nota_id}</bdi>{item.expires_at ? <> · {t('authorizationExpires')}: <bdi dir="ltr">{new Date(item.expires_at).toLocaleDateString()}</bdi></> : ''}</p></li>)}</ul> : <p className="mt-2 text-sm text-forest/60">{t('noAuthorizedAssets')}</p>}
                  {authorizedAssets.length > 0 && <form onSubmit={submitServiceRecord} className="mt-6 space-y-3 border-t border-deep/10 pt-5">
                    <h3 className="font-semibold text-deep">{t('newServiceRecord')}</h3>
                    <label className="block text-sm font-semibold">{t('selectAsset')}<Select name="asset_id" required value={selectedAssetId} onChange={e => setSelectedAssetId(e.target.value)} className={field+' mt-1.5'}>{authorizedAssets.map(item => <option key={item.asset_id} value={item.asset_id}>{item.asset_name} — {item.nota_id}</option>)}</Select></label>
                    <Field name="service_type" label="serviceType" required maxLength={100}/>
                    <Field name="service_date" label="serviceDate" type="date" required/>
                    <label className="block text-sm font-semibold">{t('serviceDescription')}<textarea name="service_description" required minLength={10} maxLength={3000} className={field+' mt-1.5 min-h-28 py-3'}/></label>
                    <label className="block text-sm font-semibold">{t('publicServiceSummary')}<textarea name="public_summary" maxLength={800} className={field+' mt-1.5 min-h-20 py-3'}/></label>
                    <Field name="reference_code" label="serviceReference"/>
                    {authorizedAssets.find(item => item.asset_id === selectedAssetId)?.scopes?.includes('service_record_public_summary')
                      ? <label className="flex items-start gap-3 rounded-xl bg-cream p-3 text-sm"><input name="is_public" type="checkbox" className="mt-1 size-4 accent-deep"/><span>{t('publishServiceRecord')}</span></label>
                      : <p className="rounded-xl bg-cream p-3 text-xs leading-5 text-forest/60">{t('publicSummaryConsentRequired')}</p>}
                    <p className="text-xs leading-5 text-forest/60">{t('serviceAttributionNotice')}</p>
                    {recordDone && <Notice>{t('serviceRecordCreated')}</Notice>}
                    <Button type="submit" disabled={busy}>{busy ? t('saving') : t('createServiceRecord')}</Button>
                  </form>}
                </section>
              )}
              {provider.status === 'verified' && providerRecords.length > 0 && (
                <section className="rounded-2xl border border-deep/10 bg-white p-5 sm:p-7">
                  <h2 className="text-xl font-semibold text-deep">{t('yourServiceRecords')}</h2>
                  <div className="mt-4 space-y-4">{providerRecords.map(record => <article key={record.id} className="rounded-xl bg-cream/70 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold text-deep">{record.service_type}</h3><bdi dir="ltr" className="text-xs text-forest/55">{record.service_date}</bdi></div>
                    <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-forest/70">{record.description}</p>
                    <details className="mt-3"><summary className="cursor-pointer text-sm font-semibold text-deep">{t('addAmendment')}</summary>
                      <form onSubmit={e => void submitAmendment(e,record.id)} className="mt-3 space-y-3">
                        <Field name="reason" label="amendmentReason" required minLength={5} maxLength={1000}/>
                        <label className="block text-sm font-semibold">{t('correctedDescription')}<textarea name="corrected_description" required minLength={10} maxLength={3000} className={field+' mt-1.5 min-h-24 py-3'}/></label>
                        <label className="block text-sm font-semibold">{t('correctedPublicSummary')}<textarea name="corrected_summary" maxLength={800} className={field+' mt-1.5 min-h-20 py-3'}/></label>
                        <Button type="submit" disabled={busy}>{t('saveAmendment')}</Button>
                      </form>
                    </details>
                  </article>)}</div>
                  {amendmentDone && <div className="mt-3"><Notice>{t('amendmentAdded')}</Notice></div>}
                </section>
              )}
              {provider.status !== 'verified' && (
                <form onSubmit={submit} className="space-y-4 rounded-2xl border border-deep/10 bg-white p-5 sm:p-7">
                  <h2 className="text-xl font-semibold text-deep">{t('providerApplication')}</h2>
                  <Field name="legal_name" label="providerLegalName" required defaultValue={application?.legal_name ?? provider.display_name} maxLength={160}/>
                  <label className="block text-sm font-semibold">{t('providerDescription')}
                    <textarea name="description" required minLength={20} maxLength={3000} defaultValue={application?.description ?? ''} className={field+' mt-1.5 min-h-28 py-3'}/>
                  </label>
                  <Field name="service_categories" label="providerCategories" required defaultValue={application?.service_categories.join(', ') ?? ''} hint="providerCategoriesHint"/>
                  <Field name="contact_email" type="email" label="providerContactEmail" required defaultValue={application?.contact_email ?? ''}/>
                  <Field name="contact_phone" label="providerContactPhone" defaultValue={application?.contact_phone ?? ''}/>
                  <Field name="service_region" label="providerRegion" required defaultValue={application?.service_region ?? ''}/>
                  <FileField name="evidence" label="providerEvidence" accept=".pdf,image/jpeg,image/png,image/webp" hint="providerEvidenceHint" />
                  <p className="text-xs leading-5 text-forest/60">{t('providerReviewDisclaimer')}</p>
                  <Button type="submit" disabled={busy}>{busy ? t('saving') : t('submitProviderApplication')}</Button>
                </form>
              )}
            </>
          )}
        </div>
      )}
    </Workspace>
  )
}
