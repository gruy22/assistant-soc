import { useCallback, useEffect, useMemo, useState } from 'react'
import { api, type Providers, type ProviderStatus, type Ticket } from './api'
import { AppContext, type AppData } from './appContext'
import { Chat } from './components/Chat'
import { History } from './components/History'
import { Icon, type IconName } from './components/Icon'
import { Stats } from './components/Stats'
import { TicketDrawer } from './components/TicketDrawer'
import { Triage } from './components/Triage'
import { loadPref, savePref } from './format'
import { humanizeError, KIND_LABEL } from './labels'

const SCREENS: { id: Screen; label: string; short: string; icon: IconName }[] = [
  { id: 'tri', label: 'Tri', short: 'Tri', icon: 'triage' },
  { id: 'assistant', label: 'Assistant', short: 'Assistant', icon: 'chat' },
  { id: 'historique', label: 'Historique', short: 'Historique', icon: 'history' },
  { id: 'tableau', label: 'Tableau de bord', short: 'Tableau', icon: 'chart' },
]

type Screen = 'tri' | 'assistant' | 'historique' | 'tableau'
type Theme = 'sombre' | 'clair'

const STATUS_REFRESH_MS = 30_000

export default function App() {
  const [screen, setScreen] = useState<Screen>(() => {
    const saved = loadPref('screen', 'tri')
    return SCREENS.some((s) => s.id === saved) ? (saved as Screen) : 'tri'
  })
  const [theme, setTheme] = useState<Theme>(() => (loadPref('theme', 'sombre') === 'clair' ? 'clair' : 'sombre'))
  const [providers, setProviders] = useState<Providers>({})
  const [status, setStatus] = useState<Record<string, ProviderStatus>>({})
  const [tickets, setTickets] = useState<Map<string, Ticket>>(new Map())
  const [openId, setOpenId] = useState<string | null>(null)
  const closeTicket = useCallback(() => setOpenId(null), [])
  const [error, setError] = useState<string | null>(null)

  // Le thème est porté par <html> : les jetons CSS changent pour toute la page
  useEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])

  useEffect(() => {
    const fail = (e: Error) => setError(humanizeError(e.message))
    api.providers().then(setProviders, fail)
    api.tickets().then((list) => setTickets(new Map(list.map((t) => [t.id, t]))), fail)
    const refreshStatus = () => api.providersStatus().then(setStatus, () => {})
    refreshStatus()
    const timer = setInterval(refreshStatus, STATUS_REFRESH_MS)
    return () => clearInterval(timer)
  }, [])

  const data = useMemo<AppData>(
    () => ({ providers, status, tickets, openTicket: setOpenId }),
    [providers, status, tickets],
  )

  const go = (id: Screen) => {
    setScreen(id)
    savePref('screen', id)
  }

  const toggleTheme = () => {
    const next = theme === 'sombre' ? 'clair' : 'sombre'
    setTheme(next)
    savePref('theme', next)
  }

  const themeButton = (
    <button type="button" className="btn btn-quiet" onClick={toggleTheme}>
      <Icon name={theme === 'sombre' ? 'sun' : 'moon'} />
      {theme === 'sombre' ? 'Thème clair' : 'Thème sombre'}
    </button>
  )

  return (
    <AppContext.Provider value={data}>
      <div className="shell">
        <aside className="sidebar">
          <div className="brand">
            <Icon name="shield" size={22} />
            Assistant SOC
          </div>
          <nav className="nav" aria-label="Écrans">
            {SCREENS.map((s) => (
              <button
                key={s.id}
                type="button"
                className="nav-item"
                aria-current={s.id === screen ? 'page' : undefined}
                onClick={() => go(s.id)}
              >
                <Icon name={s.icon} />
                {s.label}
              </button>
            ))}
          </nav>
          <section className="sidebar-section" aria-labelledby="models-title">
            <h2 id="models-title">Modèles</h2>
            <ul className="status-list">
              {Object.entries(providers).map(([name, model]) => {
                const st = status[name]
                const ok = st?.available ?? true
                return (
                  <li key={name} title={st?.detail ?? undefined}>
                    <span className={`status-dot${ok ? '' : ' off'}`} aria-hidden="true" />
                    <strong>
                      {name} <span className="muted">{st ? KIND_LABEL[st.kind] : ''}</span>
                    </strong>
                    <span className="status-text">{st ? (ok ? model : 'Indisponible') : model}</span>
                  </li>
                )
              })}
            </ul>
          </section>
          <div className="sidebar-foot">{themeButton}</div>
        </aside>

        <div className="workspace">
          <header className="topbar">
            <div className="brand">
              <Icon name="shield" size={22} />
              Assistant SOC
            </div>
            {themeButton}
          </header>

          {error && (
            <p className="notice notice-error" role="alert" style={{ margin: 16 }}>
              {error}
            </p>
          )}

          {/* Les écrans restent montés : la conversation et le suivi d'un tri ne se perdent pas */}
          <main className="screen" hidden={screen !== 'tri'}>
            <Triage active={screen === 'tri'} />
          </main>
          <main className="screen" hidden={screen !== 'assistant'} style={{ overflow: 'hidden' }}>
            <Chat />
          </main>
          <main className="screen" hidden={screen !== 'historique'}>
            <History active={screen === 'historique'} />
          </main>
          <main className="screen" hidden={screen !== 'tableau'}>
            <Stats active={screen === 'tableau'} />
          </main>

          <nav className="tabbar" aria-label="Écrans">
            {SCREENS.map((s) => (
              <button key={s.id} type="button" aria-current={s.id === screen ? 'page' : undefined} onClick={() => go(s.id)}>
                <Icon name={s.icon} />
                {s.short}
              </button>
            ))}
          </nav>
        </div>
      </div>

      {openId && <TicketDrawer id={openId} onClose={closeTicket} />}
    </AppContext.Provider>
  )
}
