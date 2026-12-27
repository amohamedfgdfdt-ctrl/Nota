import { useI18n } from '../i18n/index.tsx'
import type { Key } from '../i18n/en.ts'
import { Link } from '../lib/router.tsx'
import { api } from '../lib/api.ts'
import { Logo } from '../components/Logo.tsx'
import { LanguageSwitch, primary, secondary } from '../components/ui.tsx'

/* Record marks: shape carries the meaning, so it survives colour blindness. */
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
  const { t } = useI18n()
  const signedIn = Boolean(api.current())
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
        <section className={`${wrap} grid items-center gap-12 pb-20 pt-8 lg:grid-cols-[1.15fr_1fr] lg:pt-16`}>
          <div>
            <h1 className="text-5xl font-semibold leading-[1.05] tracking-tight text-deep sm:text-7xl">{t('tagline')}</h1>
            <p className="mt-6 max-w-xl text-lg leading-relaxed sm:text-xl">{t('heroLead')}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link to={signedIn ? '/assets' : '/signup'} className={primary}>{t('start')}</Link>
              <button type="button" onClick={() => jump('how')} className={secondary}>{t('explore')}</button>
            </div>
            <p className="mt-8 max-w-xl border-s-4 border-champagne ps-4 text-sm text-forest/80">{t('stage')}</p>
          </div>

          {/* Signature: an asset tag with its history running out of it. */}
          <figure className="mx-auto w-full max-w-sm">
            <div className="rounded-t-2xl bg-deep p-6 text-cream [clip-path:polygon(0_0,calc(100%-3.5rem)_0,100%_3.5rem,100%_100%,0_100%)] rtl:[clip-path:polygon(3.5rem_0,100%_0,100%_100%,0_100%,0_3.5rem)]">
              <span aria-hidden="true" className="block size-4 rounded-full bg-cream" />
              <p className="mt-6 text-2xl font-semibold">{t('sampleAsset')}</p>
              <p className="mt-1 text-sm text-champagne" dir="ltr">NOTA ID: SAMPLE</p>
            </div>
            <ol className="rounded-b-2xl bg-white p-6">
              {sample.map(([kind, title, by], i) => (
                <li key={title} className="relative flex gap-4 pb-6 last:pb-0">
                  {i < sample.length - 1 && <span aria-hidden="true" className="absolute bottom-0 start-[7px] top-5 w-0.5 bg-champagne" />}
                  <span className="mt-1"><Mark kind={kind} /></span>
                  <span><span className="block font-semibold">{t(title)}</span><span className="block text-sm text-forest/70">{t(by)}</span></span>
                </li>
              ))}
            </ol>
            <figcaption className="mt-3 text-center text-sm text-forest/70">{t('sampleTitle')}</figcaption>
          </figure>
        </section>

        <section id="how" className="bg-white py-20">
          <div className={wrap}>
            <h2 className={`${h2} text-deep`}>{t('howTitle')}</h2>
            <ol className="mt-10 grid gap-8 md:grid-cols-4">
              {([1, 2, 3, 4] as const).map((n) => (
                <li key={n} className="border-t-2 border-deep pt-4">
                  <span className="text-3xl font-semibold text-emerald" aria-hidden="true">{n}</span>
                  <h3 className="mt-2 text-lg font-semibold">{t(`how${n}`)}</h3>
                  <p className="mt-2 text-forest/80">{t(`how${n}Body`)}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="bg-deep py-20 text-cream">
          <div className={`${wrap} grid gap-14 lg:grid-cols-2`}>
            <div>
              <h2 className={h2}>{t('idTitle')}</h2>
              <p className="mt-5 max-w-lg text-lg leading-relaxed">{t('idBody')}</p>
            </div>
            <div>
              <h2 className="text-2xl font-semibold">{t('recTitle')}</h2>
              <p className="mt-3">{t('recBody')}</p>
              <ul className="mt-6 grid gap-3 rounded-2xl bg-cream p-6 text-forest sm:grid-cols-2">
                {([['provider', 'keyProvider'], ['owner', 'keyOwner'], ['transfer', 'keyTransfer'], ['disputed', 'keyDisputed']] as const)
                  .map(([kind, key]) => <li key={key} className="flex items-center gap-3"><Mark kind={kind} />{t(key)}</li>)}
              </ul>
              <p className="mt-5 text-sm text-champagne">{t('recNote')}</p>
            </div>
          </div>
        </section>

        <section className={`${wrap} py-20`}>
          <h2 className={`${h2} text-deep`}>{t('whoTitle')}</h2>
          <dl className="mt-8">
            {([1, 2, 3] as const).map((n) => (
              <div key={n} className="grid gap-2 border-t border-deep/20 py-6 md:grid-cols-[1fr_2fr]">
                <dt className="text-xl font-semibold">{t(`who${n}`)}</dt><dd className="text-lg text-forest/80">{t(`who${n}Body`)}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section id="privacy" className="bg-forest py-20 text-cream">
          <div className={`${wrap} grid gap-10 lg:grid-cols-2`}>
            <h2 className={h2}>{t('secTitle')}</h2>
            <ul className="space-y-5 text-lg">
              {(['sec1', 'sec2', 'sec3'] as const).map((k) => <li key={k} className="border-s-4 border-emerald ps-4">{t(k)}</li>)}
            </ul>
          </div>
        </section>

        <section id="pricing" className="bg-champagne py-20">
          <div className={wrap}>
            <h2 className={`${h2} text-deep`}>{t('priceTitle')}</h2>
            <p className="mt-3 text-lg">{t('priceIntro')}</p>
            <ul className="mt-8 grid gap-px overflow-hidden rounded-2xl bg-deep/20 md:grid-cols-3">
              {([1, 2, 3] as const).map((n) => (
                <li key={n} className="bg-cream p-6"><h3 className="text-xl font-semibold">{t(`price${n}`)}</h3><p className="mt-2">{t(`price${n}Body`)}</p></li>
              ))}
            </ul>
          </div>
        </section>

        <section id="faq" className="mx-auto max-w-3xl px-5 py-20">
          <h2 className={`${h2} mb-8 text-deep`}>{t('faqTitle')}</h2>
          {([1, 2, 3, 4] as const).map((n) => (
            <details key={n} className="border-t border-deep/20 py-2">
              <summary className="min-h-11 cursor-pointer py-3 text-lg font-semibold">{t(`q${n}`)}</summary>
              <p className="pb-4 text-forest/80">{t(`a${n}`)}</p>
            </details>
          ))}
        </section>
      </main>

      <footer className="bg-deep py-10 text-cream">
        <div className={`${wrap} flex flex-wrap items-center justify-between gap-4`}>
          <Logo light /><p>{t('tagline')}</p><LanguageSwitch light />
        </div>
      </footer>
    </>
  )
}
