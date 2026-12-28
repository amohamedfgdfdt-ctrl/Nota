import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { I18nProvider, useI18n } from './i18n/index.tsx'
import { Link, usePath } from './lib/router.tsx'
import { Landing } from './pages/Landing.tsx'
import { Forgot, Login, Reset, SignUp } from './pages/Auth.tsx'
import { recoveryToken } from './lib/supabase.ts'
import { Account } from './pages/Account.tsx'
import { AssetDetail, AssetNew, Assets, PublicPassport } from './pages/Assets.tsx'
import { Dashboard } from './pages/Dashboard.tsx'
import { ProviderCenter } from './pages/ProviderCenter.tsx'
import { Narrow, primary } from './components/ui.tsx'

// Read the recovery token once, then remove it from the address bar and history.
const token = recoveryToken(location.hash)
if (location.hash.includes('access_token=')) history.replaceState(null, '', location.pathname)

function NotFound() {
  const { t } = useI18n()
  return <Narrow title="notFound"><Link to="/" className={primary}>{t('home')}</Link></Narrow>
}
function App() {
  const path = usePath()
  const [recovery] = useState(token)
  useEffect(() => { scrollTo(0, 0) }, [path])
  if (path.startsWith('/p/')) return <PublicPassport token={decodeURIComponent(path.slice(3))} />
  if (path === '/dashboard') return <Dashboard />
  if (path === '/provider') return <ProviderCenter />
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
