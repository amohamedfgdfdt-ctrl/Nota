import { useEffect, useState, type ReactNode } from 'react'
import { Link, usePath } from '../lib/router.tsx'
import { Logo } from './Logo.tsx'
import { LanguageSwitch, secondary } from './ui.tsx'
import { useI18n } from '../i18n/index.tsx'
import { api } from '../lib/api.ts'

const navigation = [
  { to: '/dashboard', key: 'dashboard' },
  { to: '/assets', key: 'myAssets' },
  { to: '/provider', key: 'providerCenterTitle' },
  { to: '/account', key: 'settings' },
] as const

export function Workspace({ title, subtitle, children, actions }: {
  title: string
  subtitle?: string
  children: ReactNode
  actions?: ReactNode
}) {
  const { t } = useI18n()
  const path = usePath()
  const [isAdmin, setIsAdmin] = useState(false)

  useEffect(() => {
    let alive = true
    void api.session().then((session) => session ? api.rpc('is_platform_admin') : false)
      .then((value) => { if (alive) setIsAdmin(value === true) })
      .catch(() => { if (alive) setIsAdmin(false) })
    return () => { alive = false }
  }, [])

  const links = isAdmin ? [...navigation, { to: '/admin/providers', key: 'providerReviewTitle' as const }] : navigation
  const navLink = (to: string, key: typeof navigation[number]['key'] | 'providerReviewTitle') => {
    const active = path === to || (to !== '/dashboard' && path.startsWith(to + '/'))
    return (
      <Link key={to} to={to} aria-current={active ? 'page' : undefined}
        className={`flex min-h-11 items-center justify-center rounded-xl px-3 text-sm font-semibold transition-colors md:justify-start ${active ? 'bg-deep text-cream' : 'text-deep hover:bg-cream'}`}>
        {t(key)}
      </Link>
    )
  }

  return (
    <div className="min-h-screen bg-cream md:flex">
      <aside className="hidden w-60 shrink-0 border-e border-deep/10 bg-white p-5 md:flex md:flex-col print:hidden">
        <Link to="/" className="mb-9 inline-flex"><Logo /></Link>
        <nav aria-label={t('workspaceNavigation')} className="flex flex-col gap-1">
          {links.map(({ to, key }) => navLink(to, key))}
        </nav>
        <div className="mt-auto border-t border-deep/10 pt-5 text-xs leading-5 text-forest/55">NOTA · {t('tagline')}</div>
      </aside>

      <div className="min-w-0 flex-1 pb-24 md:pb-8">
        <header className="sticky top-0 z-20 border-b border-deep/10 bg-cream/95 backdrop-blur print:hidden">
          <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
            <Link to="/" className="shrink-0 md:invisible"><Logo /></Link>
            <div className="ms-auto"><LanguageSwitch /></div>
          </div>
        </header>

        <main className="mx-auto max-w-6xl px-4 py-7 sm:px-6 sm:py-10">
          <div className="mb-7 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div className="min-w-0">
              <h1 className="break-words text-3xl font-semibold tracking-tight text-deep sm:text-4xl">{title}</h1>
              {subtitle && <p className="mt-2 max-w-2xl text-sm leading-6 text-forest/70 sm:text-base">{subtitle}</p>}
            </div>
            {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
          </div>
          {children}
        </main>

        <footer className="border-t border-deep/10 px-4 py-6 text-center text-xs text-forest/55 md:hidden">
          NOTA · {t('tagline')}
        </footer>
      </div>

      <nav aria-label={t('workspaceNavigation')} className={`fixed inset-x-0 bottom-0 z-30 grid ${isAdmin ? "grid-cols-5" : "grid-cols-4"} gap-1 border-t border-deep/15 bg-white/95 p-2 pb-[max(.5rem,env(safe-area-inset-bottom))] backdrop-blur md:hidden print:hidden">
        {navigation.map(({ to, key }) => navLink(to, key))}
      </nav>
    </div>
  )
}

export const subtleButton = `${secondary} min-h-10 rounded-lg px-4 text-sm`
