import { useEffect, useState } from 'react'
import { api, type Providers } from './api'
import { AnalysisPanel } from './components/AnalysisPanel'
import { Chat } from './components/Chat'
import { Results } from './components/Results'
import { Stats } from './components/Stats'
import { loadPref, savePref } from './format'

const TABS = [
  { id: 'chat', label: 'Chat' },
  { id: 'analysis', label: 'Analyse des tickets' },
  { id: 'results', label: 'Résultats' },
  { id: 'stats', label: 'Statistiques' },
] as const

type Tab = (typeof TABS)[number]['id']

export default function App() {
  const [tab, setTab] = useState<Tab>(() => {
    const saved = loadPref('tab', 'chat')
    return TABS.some((t) => t.id === saved) ? (saved as Tab) : 'chat'
  })
  const [providers, setProviders] = useState<Providers>({})
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api.providers().then(setProviders, (e: Error) => setError(`API injoignable : ${e.message}`))
  }, [])

  const selectTab = (id: Tab) => {
    setTab(id)
    savePref('tab', id)
  }

  return (
    <div className="app">
      <header className="topbar">
        <h1>Assistant SOC</h1>
        <nav className="tabs" aria-label="Écrans">
          {TABS.map((t) => (
            <button key={t.id} type="button" className={t.id === tab ? 'active' : ''} onClick={() => selectTab(t.id)}>
              {t.label}
            </button>
          ))}
        </nav>
      </header>
      {error && <p className="banner-error">{error}</p>}
      {/* Les écrans restent montés : la conversation et le suivi des analyses ne se perdent pas en changeant d'onglet */}
      <div className="screen" hidden={tab !== 'chat'}>
        <Chat providers={providers} />
      </div>
      <div className="screen scroll" hidden={tab !== 'analysis'}>
        <AnalysisPanel providers={providers} active={tab === 'analysis'} />
      </div>
      <div className="screen scroll" hidden={tab !== 'results'}>
        <Results providers={providers} active={tab === 'results'} />
      </div>
      <div className="screen scroll" hidden={tab !== 'stats'}>
        <Stats active={tab === 'stats'} />
      </div>
    </div>
  )
}
