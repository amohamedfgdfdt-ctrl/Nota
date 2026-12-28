import { useCallback, useEffect, useState } from 'react'
import { useI18n } from '../i18n/index.tsx'
import type { Key } from '../i18n/en.ts'
import { api, isPlatformAdmin } from '../lib/api.ts'
import { ApiError } from '../lib/supabase.ts'
import { navigate } from '../lib/router.tsx'
import { Button, Field, Notice, Select, field } from '../components/ui.tsx'
import { Workspace } from '../components/Workspace.tsx'

type Plan = {
  id: string; code: string; audience: string; name_en: string; name_ar: string
  description_en: string; description_ar: string; price_amount: number | null
  currency: string; billing_interval: 'none' | 'monthly' | 'yearly' | 'custom'
  features_en: string[]; features_ar: string[]; is_active: boolean; sort_order: number
}
type PlanRequest = { id: string; provider_id: string; plan_id: string; status: string; created_at: string; requested_price: number | null; currency: string; billing_interval: string }
type EnterpriseInquiry = { id: string; organization_name: string; contact_email: string; message: string; status: string; created_at: string }

export function AdminBilling() {
  const { t, locale } = useI18n()
  const [plans, setPlans] = useState<Plan[]>([])
  const [requests, setRequests] = useState<PlanRequest[]>([])
  const [inquiries, setInquiries] = useState<EnterpriseInquiry[]>([])
  const [prices, setPrices] = useState<Record<string, string>>({})
  const [intervals, setIntervals] = useState<Record<string, Plan['billing_interval']>>({})
  const [active, setActive] = useState<Record<string, boolean>>({})
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState<Key | null>(null)
  const [notice, setNotice] = useState<Key | null>(null)

  const load = useCallback(async () => {
    setLoading(true); setError(null)
    try {
      const session = await api.session()
      if (!session) return navigate('/login', true)
      if (!(await isPlatformAdmin())) return navigate('/', true)
      const [planRows, requestRows, inquiryRows] = await Promise.all([
        api.rest('subscription_plans?select=id,code,audience,name_en,name_ar,description_en,description_ar,price_amount,currency,billing_interval,features_en,features_ar,is_active,sort_order&order=sort_order.asc'),
        api.rest('provider_plan_requests?select=id,provider_id,plan_id,status,created_at,requested_price,currency,billing_interval&order=created_at.desc&limit=100'),
        api.rest('enterprise_inquiries?select=id,organization_name,contact_email,message,status,created_at&order=created_at.desc&limit=100'),
      ])
      const nextPlans = planRows as Plan[]
      setPlans(nextPlans)
      setPrices(Object.fromEntries(nextPlans.map(p => [p.id, p.price_amount == null ? '' : String(p.price_amount)])))
      setIntervals(Object.fromEntries(nextPlans.map(p => [p.id, p.billing_interval])))
      setActive(Object.fromEntries(nextPlans.map(p => [p.id, p.is_active])))
      setRequests(requestRows as PlanRequest[])
      setInquiries(inquiryRows as EnterpriseInquiry[])
    } catch (cause) { setError(cause instanceof ApiError ? cause.key : 'errGeneric') }
    finally { setLoading(false) }
  }, [])

  useEffect(() => { void load() }, [load])

  async function savePlan(plan: Plan) {
    const raw = prices[plan.id] ?? ''
    const amount = raw.trim() === '' ? null : Number(raw)
    if (amount !== null && (!Number.isFinite(amount) || amount < 0 || amount > 999999999)) {
      setError('invalidPlanPrice'); return
    }
    if (amount === null && intervals[plan.id] !== 'custom' && plan.code !== 'provider_pro') {
      setError('invalidPlanPrice'); return
    }
    setBusy(plan.id); setError(null); setNotice(null)
    try {
      const session = await api.session()
      if (!session) return navigate('/login', true)
      await api.rest(`subscription_plans?id=eq.${encodeURIComponent(plan.id)}`, {
        method: 'PATCH',
        body: { price_amount: amount, billing_interval: intervals[plan.id], is_active: active[plan.id], updated_by: session.user_id, updated_at: new Date().toISOString() },
      })
      setNotice('planSaved')
      await load()
    } catch (cause) { setError(cause instanceof ApiError ? cause.key : 'errGeneric') }
    finally { setBusy('') }
  }

  async function updateRequest(id: string, status: string) {
    setBusy(id); setError(null); setNotice(null)
    try {
      await api.rest(`provider_plan_requests?id=eq.${encodeURIComponent(id)}`, { method: 'PATCH', body: { status, updated_at: new Date().toISOString() } })
      setNotice('requestUpdated'); await load()
    } catch (cause) { setError(cause instanceof ApiError ? cause.key : 'errGeneric') }
    finally { setBusy('') }
  }

  async function updateInquiry(id: string, status: string) {
    setBusy(id); setError(null); setNotice(null)
    try {
      await api.rest(`enterprise_inquiries?id=eq.${encodeURIComponent(id)}`, { method: 'PATCH', body: { status, updated_at: new Date().toISOString() } })
      setNotice('inquiryUpdated'); await load()
    } catch (cause) { setError(cause instanceof ApiError ? cause.key : 'errGeneric') }
    finally { setBusy('') }
  }

  const planName = (p: Plan) => locale === 'ar' ? p.name_ar : p.name_en
  return <Workspace title={t('adminBillingTitle')} subtitle={t('adminBillingSubtitle')}>
    {error && <div className="mb-4"><Notice tone="error">{t(error)}</Notice></div>}
    {notice && <div className="mb-4"><Notice>{t(notice)}</Notice></div>}
    {loading ? <div role="status" className="rounded-2xl bg-white p-8 text-center">{t('loading')}</div> : (
      <div className="space-y-8">
        <section className="rounded-2xl border border-amber-300/60 bg-amber-50 p-4 text-sm leading-6 text-amber-950">
          <strong>{t('paymentsNotActiveTitle')}</strong>
          <p className="mt-1">{t('paymentsNotActiveBody')}</p>
        </section>
        <section className="space-y-4">
          <div><h2 className="text-xl font-semibold text-deep">{t('managePlans')}</h2><p className="mt-1 text-sm text-forest/65">{t('managePlansHint')}</p></div>
          {plans.map(plan => <article key={plan.id} className="rounded-2xl border border-deep/10 bg-white p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div><span className="text-xs font-semibold uppercase tracking-wide text-forest/50">{t(plan.audience as Key)}</span><h3 className="mt-1 text-lg font-semibold text-deep">{planName(plan)}</h3><p className="mt-1 text-sm text-forest/65">{locale === 'ar' ? plan.description_ar : plan.description_en}</p></div>
              <span className={`rounded-full px-3 py-1 text-xs font-semibold ${active[plan.id] ? 'bg-emerald/10 text-deep' : 'bg-cream text-forest/60'}`}>{t(active[plan.id] ? 'planActive' : 'planInactive')}</span>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
              <Field name={`price-${plan.id}`} label="planPrice" type="number" min="0" step="0.01" value={prices[plan.id] ?? ''} onChange={e => setPrices(v => ({...v,[plan.id]:e.target.value}))} hint="planPriceHint"/>
              <label className="block text-sm font-semibold">{t('billingPeriod')}
                <Select value={intervals[plan.id] ?? plan.billing_interval} onChange={e => setIntervals(v => ({...v,[plan.id]:e.target.value as Plan['billing_interval']}))} className={field+' mt-1.5'}>
                  <option value="none">{t('noBilling')}</option><option value="monthly">{t('monthly')}</option><option value="yearly">{t('yearly')}</option><option value="custom">{t('custom')}</option>
                </Select>
              </label>
              <Button type="button" disabled={busy===plan.id} onClick={() => void savePlan(plan)}>{busy===plan.id ? t('saving') : t('savePlan')}</Button>
            </div>
            <label className="mt-4 inline-flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={active[plan.id] ?? plan.is_active} onChange={e => setActive(v => ({...v,[plan.id]:e.target.checked}))} className="size-4 accent-deep"/>{t('showPlanPublicly')}</label>
          </article>)}
        </section>

        <section className="space-y-3">
          <div><h2 className="text-xl font-semibold text-deep">{t('providerPlanRequests')}</h2><p className="mt-1 text-sm text-forest/65">{t('providerPlanRequestsHint')}</p></div>
          {requests.length===0 ? <Notice>{t('noPlanRequests')}</Notice> : requests.map(request => <article key={request.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-deep/10 bg-white p-4">
            <div><p className="font-semibold text-deep">{t('providerPlanRequest')}</p><p className="mt-1 text-xs text-forest/60"><bdi dir="ltr">{request.provider_id}</bdi> · {new Date(request.created_at).toLocaleDateString()}</p><p className="mt-1 text-xs text-forest/60">{t(request.status as Key)}</p></div>
            <div className="flex flex-wrap gap-2"><Button type="button" disabled={busy===request.id} onClick={() => void updateRequest(request.id,'contacted')}>{t('markContacted')}</Button><button type="button" disabled={busy===request.id} onClick={() => void updateRequest(request.id,'closed')} className="min-h-11 rounded-xl border border-deep/20 px-4 text-sm font-semibold">{t('closeRequest')}</button></div>
          </article>)}
        </section>

        <section className="space-y-3">
          <div><h2 className="text-xl font-semibold text-deep">{t('enterpriseInquiries')}</h2><p className="mt-1 text-sm text-forest/65">{t('enterpriseInquiriesHint')}</p></div>
          {inquiries.length===0 ? <Notice>{t('noEnterpriseInquiries')}</Notice> : inquiries.map(item => <article key={item.id} className="rounded-xl border border-deep/10 bg-white p-4">
            <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-semibold text-deep">{item.organization_name}</h3><p className="mt-1 text-sm text-forest/65">{item.contact_email}</p></div><span className="text-xs text-forest/50">{new Date(item.created_at).toLocaleDateString()}</span></div>
            <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-forest/75">{item.message}</p>
            <div className="mt-3 flex flex-wrap items-center gap-2"><span className="text-xs text-forest/60">{t(item.status as Key)}</span><Button type="button" disabled={busy===item.id} onClick={() => void updateInquiry(item.id,'contacted')}>{t('markContacted')}</Button><button type="button" disabled={busy===item.id} onClick={() => void updateInquiry(item.id,'closed')} className="min-h-11 rounded-xl border border-deep/20 px-4 text-sm font-semibold">{t('closeRequest')}</button></div>
          </article>)}
        </section>
      </div>
    )}
  </Workspace>
}
