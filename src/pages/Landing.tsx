import { useEffect, useState, type FormEvent } from 'react'
import { useI18n } from '../i18n/index.tsx'
import type { Key } from '../i18n/en.ts'
import { Link, navigate } from '../lib/router.tsx'
import { api } from '../lib/api.ts'
import { Logo } from '../components/Logo.tsx'
import { Button, Field, LanguageSwitch, Notice, field, primary, secondary } from '../components/ui.tsx'
import { usePath } from '../lib/router.tsx'
import { isPlatformAdmin } from '../lib/api.ts'
import { DashboardContent } from './Dashboard.tsx'

/* Record marks: shape carries the meaning, so it survives colour blindness. */
type SubscriptionPlan = { id: string; code: string; audience: string; name_en: string; name_ar: string; description_en: string; description_ar: string; price_amount: number | null; currency: string; billing_interval: string; features_en: string[]; features_ar: string[]; sort_order: number }

const marks = {
  provider: 'bg-emerald',
  owner: 'border-2 border-deep bg-white rounded-full',
  transfer: 'bg-champagne border-2 border-deep rotate-45',
  disputed: 'border-2 border-dashed border-danger bg-white',
} as const
const Mark = ({ kind }: { kind: keyof typeof marks }) => <span aria-hidden="true" className={`block size-4 shrink-0 ${marks[kind]}`} />

const wrap = 'mx-auto max-w-6xl px-5'
const h2 = 'text-3xl font-semibold tracking-tight sm:text-4xl'
const jump = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })

export function Landing() {
  const { t, locale } = useI18n()
  const path = usePath()
  const signedIn = Boolean(api.current())
  const [isAdmin, setIsAdmin] = useState(false)
  const [plans, setPlans] = useState<SubscriptionPlan[]>([])
  const [plansLoading, setPlansLoading] = useState(true)
  const [plansError, setPlansError] = useState(false)
  const [enterpriseBusy, setEnterpriseBusy] = useState(false)
  const [enterpriseDone, setEnterpriseDone] = useState(false)
  const [enterpriseError, setEnterpriseError] = useState<Key | null>(null)
  useEffect(() => {
    if (!signedIn) return
    let alive = true
    void isPlatformAdmin().then((value) => { if (alive) setIsAdmin(value) })
    return () => { alive = false }
  }, [signedIn])
  useEffect(() => {
    let alive = true
    void api.rpcPublic('list_public_subscription_plans')
      .then((rows) => { if (alive) setPlans(Array.isArray(rows) ? rows as SubscriptionPlan[] : []) })
      .catch(() => { if (alive) setPlansError(true) })
      .finally(() => { if (alive) setPlansLoading(false) })
    return () => { alive = false }
  }, [])

  async function submitEnterpriseInquiry(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    setEnterpriseBusy(true); setEnterpriseError(null); setEnterpriseDone(false)
    try {
      const session = await api.session()
      if (!session) return navigate('/login')
      const profiles = await api.rest(`profiles?id=eq.${encodeURIComponent(session.user_id)}&select=account_type`)
      if ((profiles[0] as {account_type?:string} | undefined)?.account_type !== 'business') { setEnterpriseError('enterpriseBusinessOnly'); return }
      await api.rest('enterprise_inquiries', { method: 'POST', body: { user_id: session.user_id, organization_name: String(data.get('organization_name') ?? '').trim(), contact_email: String(data.get('contact_email') ?? '').trim(), message: String(data.get('message') ?? '').trim() } })
      setEnterpriseDone(true); form.reset()
    } catch { setEnterpriseError('errGeneric') }
    finally { setEnterpriseBusy(false) }
  }
  const workspaceLinks = [
    { to: '/', key: 'dashboard' as const },
    { to: '/assets', key: 'myAssets' as const },
    { to: '/provider', key: 'providerCenterTitle' as const },
    { to: '/account', key: 'settings' as const },
    ...(isAdmin ? [{ to: '/admin/providers', key: 'providerReviewNav' as const }, { to: '/admin/billing', key: 'adminBillingNav' as const }] : []),
  ]
  const nav: [string, Key][] = [['how', 'navHow'], ['privacy', 'navSecurity'], ['pricing', 'navPricing'], ['faq', 'navFaq']]
  const sample: [keyof typeof marks, Key, Key][] = [
    ['owner', 'sample1', 'sample1By'], ['provider', 'sample2', 'sample2By'],
    ['transfer', 'sample3', 'sample3By'], ['disputed', 'sample4', 'sample4By'],
  ]
  return (
    <>
      <header className={`${wrap} flex flex-wrap items-center gap-x-6 gap-y-1 py-4`}>
        <Logo />
        <nav className="order-last flex w-full justify-between text-sm md:order-none md:w-auto md:gap-6">
          {nav.map(([id, key]) => <button key={id} type="button" onClick={() => jump(id)} className="min-h-11 text-forest/80 hover:text-deep">{t(key)}</button>)}
        </nav>
        <div className="ms-auto flex items-center">
          <LanguageSwitch />
          <Link to={signedIn ? '/account' : '/login'} className="inline-flex min-h-11 items-center px-2 text-sm font-semibold text-deep">{t(signedIn ? 'account' : 'login')}</Link>
        </div>
      </header>

      <main>
        <section className={`${wrap} grid items-center gap-10 pb-14 pt-8 lg:grid-cols-[.9fr_1.1fr] lg:pb-16 lg:pt-12`}>
          <div>
            <div className="mb-4 flex flex-wrap items-start gap-3">
              <p className="inline-flex rounded-full border border-emerald/30 bg-white px-3 py-1 text-xs font-semibold text-deep">{t('sampleTitle')}</p>
              <details className="relative">
                <summary className="inline-flex min-h-8 cursor-pointer list-none items-center gap-2 rounded-full border border-deep/15 bg-white px-3 py-1 text-xs font-semibold text-deep transition-colors hover:border-emerald/50 hover:bg-emerald/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald">
                  <span>{t('assetExamples')}</span>
                  <span aria-hidden="true" className="text-sm leading-none transition-transform [&_details[open]_&]:rotate-180">⌄</span>
                </summary>
                <div className="absolute start-0 top-full z-20 mt-2 w-64 rounded-xl border border-deep/10 bg-white p-3 shadow-xl shadow-deep/10">
                  <p className="mb-2 text-xs leading-5 text-forest/60">{t('assetExamplesHint')}</p>
                  <ul className="grid grid-cols-2 gap-2 text-xs font-medium text-deep">
                    {t('assetExamplesList').split('|').map((example) => <li key={example} className="rounded-lg bg-cream/70 px-2.5 py-2">{example}</li>)}
                  </ul>
                </div>
              </details>
            </div>
            <h1 className="text-5xl font-semibold leading-[1.05] tracking-tight text-deep sm:text-6xl">{t('tagline')}</h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed">{t('heroLead')}</p>
            <div className="mt-7 flex flex-wrap gap-3"><Link to={signedIn ? '/assets' : '/signup'} className={primary}>{t('start')}</Link><button type="button" onClick={() => jump('how')} className={secondary}>{t('explore')}</button></div>
            <p className="mt-6 max-w-xl border-s-4 border-champagne ps-4 text-sm text-forest/80">{t('stage')}</p>
          </div>
          <div className="mx-auto grid w-full max-w-2xl gap-4 sm:grid-cols-[.9fr_1.1fr] sm:items-center">
            <div className="rounded-2xl border border-deep/10 bg-white p-4 shadow-lg shadow-deep/5">
              <div className="flex items-center justify-between"><span className="text-sm font-bold text-deep">NOTA</span><span className="rounded-full bg-emerald/10 px-2 py-1 text-[10px] font-semibold text-deep">ASSETS</span></div>
              <div className="mt-4 flex items-center justify-between"><span className="text-sm font-semibold">{t('who1')}</span><span className="text-xs text-forest/50">03</span></div>
              <div className="mt-3 space-y-2">{['Vehicle · Toyota Corolla','Laptop · ThinkPad','Camera · Sony Alpha'].map((item, i) => <div key={item} className="flex items-center gap-3 rounded-xl border border-deep/10 bg-cream/60 p-3"><span className="grid size-9 place-items-center rounded-lg bg-deep text-cream"><span className="text-xs font-bold">{['V','L','C'][i]}</span></span><span className="min-w-0 flex-1"><span className="block truncate text-xs font-semibold text-deep">{item.split(' · ')[0]}</span><span className="block truncate text-[10px] text-forest/55">{item.split(' · ')[1]}</span></span><span className="size-2 rounded-full bg-emerald"/></div>)}</div>
              <div className="mt-4 flex items-center justify-between border-t border-deep/10 pt-3 text-[10px] text-forest/50"><span>NOTA / Workspace</span><span>●●●</span></div>
            </div>
            <div className="rounded-2xl border border-deep/10 bg-white p-4 shadow-xl shadow-deep/10 sm:-ms-5 sm:mt-10">
              <div className="flex items-center justify-between"><span className="text-sm font-bold text-deep">NOTA</span><span className="rounded-full bg-emerald/10 px-2 py-1 text-[10px] font-semibold text-deep">PUBLIC PASSPORT</span></div>
              <div className="mt-4 rounded-xl bg-deep p-4 text-cream"><p className="text-[10px] tracking-widest text-champagne">NOTA ID · SAMPLE</p><p className="mt-2 text-lg font-semibold">{t('sampleAsset')}</p><p className="mt-1 text-xs text-cream/60">Toyota · Corolla</p></div>
              <div className="mt-4 grid grid-cols-2 gap-3"><div><p className="text-[9px] text-forest/50">{t('assetStatus')}</p><p className="mt-1 text-xs font-semibold text-deep">{t('active')}</p></div><div><p className="text-[9px] text-forest/50">{t('registeredOn')}</p><p className="mt-1 text-xs font-semibold text-deep">12 Jun 2026</p></div></div>
              <div className="mt-4 border-t border-deep/10 pt-3"><p className="text-xs font-semibold text-deep">{t('serviceHistoryTitle')}</p><div className="mt-3 flex gap-2"><span className="mt-1 size-2 rounded-full bg-emerald"/><span><span className="block text-xs font-semibold text-deep">{t('sample2')}</span><span className="block text-[10px] text-forest/55">{t('sample2By')}</span></span></div></div>
            </div>
          </div>
        </section>
        {signedIn && (
          <section className={`${wrap} py-10 sm:py-12`} aria-label={t('dashboardTitle')}>
            <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="text-2xl font-semibold tracking-tight text-deep sm:text-3xl">{t('dashboardTitle')}</h2>
                <p className="mt-2 text-sm text-forest/70">{t('dashboardSubtitle')}</p>
              </div>
              <Link to="/assets/new" className={primary}>{t('addAsset')}</Link>
            </div>
            <DashboardContent />
          </section>
        )}
        <section id="how" className="bg-white py-12 sm:py-14"><div className={wrap}>
          <div className="flex flex-wrap items-end justify-between gap-3"><h2 className={`${h2} text-deep`}>{t('howTitle')}</h2><p className="max-w-md text-sm text-forest/65">{t('whoTitle')}</p></div>
          <ol className="mt-7 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">{([1, 2, 3, 4] as const).map(n => <li key={n} className="rounded-xl border border-deep/10 bg-cream/60 p-4"><span className="text-2xl font-semibold text-emerald" aria-hidden="true">0{n}</span><h3 className="mt-2 font-semibold text-deep">{t(`how${n}`)}</h3><p className="mt-1 text-sm leading-6 text-forest/75">{t(`how${n}Body`)}</p></li>)}</ol>
          <div className="mt-8 grid gap-4 border-t border-deep/10 pt-6 md:grid-cols-3">{([1, 2, 3] as const).map(n => <div key={n}><h3 className="font-semibold text-deep">{t(`who${n}`)}</h3><p className="mt-1 text-sm leading-6 text-forest/70">{t(`who${n}Body`)}</p></div>)}</div>
        </div></section>
        <section id="privacy" className="bg-deep py-12 text-cream sm:py-14"><div className={`${wrap} grid gap-8 lg:grid-cols-2`}>
          <div><h2 className={h2}>{t('idTitle')}</h2><p className="mt-4 max-w-xl leading-7 text-cream/80">{t('idBody')}</p><h3 className="mt-7 text-xl font-semibold">{t('recTitle')}</h3><p className="mt-2 text-sm leading-6 text-cream/75">{t('recBody')}</p></div>
          <div><ul className="grid gap-3 rounded-2xl bg-cream p-5 text-forest sm:grid-cols-2">{([['provider','keyProvider'],['owner','keyOwner'],['transfer','keyTransfer'],['disputed','keyDisputed']] as const).map(([kind,key]) => <li key={key} className="flex items-center gap-3"><Mark kind={kind}/>{t(key)}</li>)}</ul><ul className="mt-5 space-y-3 text-sm leading-6">{(['sec1','sec2','sec3'] as const).map(k => <li key={k} className="border-s-4 border-emerald ps-4">{t(k)}</li>)}</ul><p className="mt-4 text-xs text-champagne">{t('recNote')}</p></div>
        </div></section>
        <section id="pricing" className="bg-champagne py-12 sm:py-14"><div className={wrap}>
          <h2 className={`${h2} text-deep`}>{t("priceTitle")}</h2><p className="mt-2 text-forest/75">{t("priceIntro")}</p>
          {plansLoading ? <p className="mt-6 text-sm text-forest/65">{t("loading")}</p> : plansError ? <Notice tone="error">{t("plansUnavailable")}</Notice> : (
            <ul className="mt-6 grid gap-4 md:grid-cols-2 lg:grid-cols-4">{plans.map(plan => {
              const formattedPrice = plan.price_amount == null ? "" : new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-EG", { style: "currency", currency: plan.currency, maximumFractionDigits: 0 }).format(plan.price_amount)
              const price = plan.price_amount === 0 ? t("freePlan") : plan.price_amount == null ? (plan.billing_interval === "custom" ? t("customPricing") : t("pricePending")) : plan.billing_interval === "custom" ? formattedPrice : `${formattedPrice} / ${t(plan.billing_interval === "yearly" ? "yearly" : "monthly")}`
              const features = locale === "ar" ? plan.features_ar : plan.features_en
              return <li key={plan.id} className="flex flex-col rounded-2xl border border-deep/10 bg-cream p-5 shadow-sm">
                <span className="text-xs font-semibold text-emerald">{t(plan.audience as Key)}</span>
                <h3 className="mt-2 text-lg font-semibold text-deep">{locale === "ar" ? plan.name_ar : plan.name_en}</h3>
                <p className="mt-2 min-h-12 text-sm leading-6 text-forest/70">{locale === "ar" ? plan.description_ar : plan.description_en}</p>
                <p className="mt-4 text-2xl font-bold text-deep">{price}</p>
                {features.length > 0 && <ul className="mt-4 flex-1 space-y-2 border-t border-deep/10 pt-4 text-sm text-forest/75">{features.map((feature,i) => <li key={`${plan.id}-${i}`} className="flex gap-2"><span className="text-emerald">✓</span><span>{feature}</span></li>)}</ul>}
                <div className="mt-5">{plan.audience === "enterprise" ? <button type="button" onClick={() => jump("enterprise-contact")} className={`${secondary} w-full`}>{t("requestQuote")}</button> : <Link to={plan.code === "provider_pro" ? (signedIn ? "/provider" : "/signup") : (signedIn ? "/assets" : "/signup")} className={`${primary} w-full`}>{plan.code === "provider_pro" ? t("requestUpgrade") : t("startForFree")}</Link>}</div>
              </li>
            })}</ul>
          )}
          <div className="mt-6 rounded-xl border border-deep/10 bg-cream/80 p-4 text-sm leading-6 text-forest/70"><p className="font-semibold text-deep">{t("paymentMethodsPlanned")}</p><p className="mt-1">{t("paymentsNotActiveBody")}</p></div>
          <div id="enterprise-contact" className="mt-8 grid gap-5 rounded-2xl bg-deep p-5 text-cream sm:p-7 md:grid-cols-2">
            <div><h3 className="text-xl font-semibold">{t("enterpriseQuoteTitle")}</h3><p className="mt-2 text-sm leading-6 text-cream/75">{t("enterpriseQuoteHint")}</p></div>
            {signedIn ? <form onSubmit={submitEnterpriseInquiry} className="space-y-3">
              <Field name="organization_name" label="organizationName" required maxLength={160}/>
              <Field name="contact_email" label="contactEmail" type="email" required maxLength={254}/>
              <label className="block text-sm font-semibold">{t("enterpriseMessage")}<textarea name="message" required minLength={10} maxLength={2000} className={`${field} mt-1.5 min-h-24 py-3`}/></label>
              {enterpriseError && <Notice tone="error">{t(enterpriseError)}</Notice>}
              {enterpriseDone && <Notice>{t("enterpriseInquirySent")}</Notice>}
              <Button type="submit" disabled={enterpriseBusy}>{enterpriseBusy ? t("sending") : t("requestQuote")}</Button>
            </form> : <div className="flex flex-col items-start justify-center gap-3"><p className="text-sm text-cream/75">{t("signInForEnterprise")}</p><Link to="/signup" className={primary}>{t("createBusinessAccount")}</Link></div>}
          </div>
          <div className="mt-8 grid gap-6 lg:grid-cols-[.7fr_1.3fr]"><h2 className="text-xl font-semibold text-deep">{t("faqTitle")}</h2><div className="grid gap-x-8 sm:grid-cols-2">{([1,2,3,4] as const).map(n => <details key={n} className="border-t border-deep/20 py-2"><summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold text-deep">{t(`q${n}`)}</summary><p className="pb-3 text-sm leading-6 text-forest/75">{t(`a${n}`)}</p></details>)}</div></div>
        </div></section>
      </main>

      {signedIn && (
        <nav aria-label={t('workspaceNavigation')} className={`fixed inset-x-0 bottom-0 z-30 grid ${isAdmin ? 'grid-cols-6' : 'grid-cols-4'} gap-1 border-t border-deep/15 bg-white p-2 pb-[max(.5rem,env(safe-area-inset-bottom))] md:hidden print:hidden`}>
          {workspaceLinks.map(({ to, key }) => {
            const active = path === to || (to !== '/' && path.startsWith(to + '/'))
            return (
              <Link key={to} to={to} aria-current={active ? 'page' : undefined}
                className={`flex min-h-11 items-center justify-center rounded-xl px-3 ${isAdmin ? 'text-[10px]' : 'text-sm'} font-semibold transition-colors ${active ? 'bg-deep text-cream' : 'text-deep hover:bg-cream'}`}>
                {t(key)}
              </Link>
            )
          })}
        </nav>
      )}

      <footer className={`bg-deep py-10 text-cream ${signedIn ? 'pb-28' : ''}`}>
        <div className={`${wrap} flex flex-wrap items-center justify-between gap-4`}>
          <Logo light /><p>{t('tagline')}</p><LanguageSwitch light />
        </div>
      </footer>
    </>
  )
}
