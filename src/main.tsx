import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { I18nProvider, useI18n } from './i18n/index.tsx'
import { Link, navigate, usePath } from './lib/router.tsx'
import { Landing } from './pages/Landing.tsx'
import { Forgot, Login, Reset, SignUp } from './pages/Auth.tsx'
import { recoveryToken } from './lib/supabase.ts'
import { api } from './lib/api.ts'
import { Account } from './pages/Account.tsx'
import { AssetDetail, AssetNew, Assets, PublicPassport } from './pages/Assets.tsx'
import { Dashboard } from './pages/Dashboard.tsx'
import { ProviderCenter } from './pages/ProviderCenter.tsx'
import { ProviderReview } from './pages/ProviderReview.tsx'
import { AdminBilling } from './pages/AdminBilling.tsx'
import { Narrow, primary } from './components/ui.tsx'

// Read the recovery token once, then remove it from the address bar and history.
const initialAuthHash = location.hash
const token = recoveryToken(initialAuthHash)
const hasAuthCallback = initialAuthHash.includes('access_token=')
if (hasAuthCallback) history.replaceState(null, '', location.pathname + location.search)

function NotFound() {
  const { t } = useI18n()
  return <Narrow title="notFound"><Link to="/" className={primary}>{t('home')}</Link></Narrow>
}
function App() {
  const path = usePath()
  const [recovery] = useState(token)
  useEffect(() => { scrollTo(0, 0) }, [path])
  useEffect(() => {
    if (!hasAuthCallback) return
    void api.consumeAuthCallback(initialAuthHash)
      .then((type) => navigate(type === 'recovery' ? '/reset' : '/account', true))
      .catch(() => navigate('/login', true))
  }, [])
  if (path.startsWith('/p/')) return <PublicPassport token={decodeURIComponent(path.slice(3))} />
  if (path === '/dashboard') return <Dashboard />
  if (path === '/provider') return <ProviderCenter />
  if (path === '/admin/providers') return <ProviderReview />
  if (path === '/admin/billing') return <AdminBilling />
  if (path === '/assets') return <Assets />
  if (path === '/assets/new') return <AssetNew />
  if (path.startsWith('/assets/')) return <AssetDetail id={decodeURIComponent(path.slice('/assets/'.length))} />
  switch (path) {
    case '/': return <Landing />
    case '/signup': return <SignUp />
    case '/login': return <Login />
    case '/forgot': return <Forgot />
    case '/reset': return <Reset token={recovery} />
    case '/account': return <Account />
    default: return <NotFound />
  }
}
createRoot(document.getElementById('root')!).render(<StrictMode><I18nProvider><App /></I18nProvider></StrictMode>)
