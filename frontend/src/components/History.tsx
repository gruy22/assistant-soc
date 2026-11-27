import { useEffect, useState } from 'react'
import { api, type Analysis } from '../api'
import { useApp } from '../appContext'
import { formatDate } from '../format'
import { humanizeError, MODE_LABEL, modeLabel, severityLabel } from '../labels'

const LIMIT = 200
const SEVERITY_FILTERS = ['HIGH', 'MEDIUM', 'LOW', 'INCERTITUDE', 'NON RECONNUE'] as const

/** Toutes les analyses enregistrées, les plus récentes d'abord ; une ligne ouvre le détail du ticket. */
export function History({ active }: { active: boolean }) {
  const { providers, tickets, openTicket } = useApp()
  const [ticket, setTicket] = useState('')
  const [severity, setSeverity] = useState('')
  const [provider, setProvider] = useState('')
  const [mode, setMode] = useState('')
  const [loaded, setLoaded] = useState<{ key: string; rows: Analysis[]; error: string | null } | null>(null)

  const filters = { ticket_id: ticket.trim().toUpperCase(), severity, provider, mode, limit: LIMIT }
  // Une requête par combinaison de filtres ; rechargée à chaque affichage de l'écran
  const key = JSON.stringify(filters)
  const loading = active && loaded?.key !== key

  useEffect(() => {
    if (!active) return
    let current = true
    api.analyses(JSON.parse(key)).then(
      (rows) => current && setLoaded({ key, rows, error: null }),
      (e: Error) => current && setLoaded({ key, rows: [], error: humanizeError(e.message) }),
    )
    return () => {
      current = false
    }
  }, [active, key])

  const rows = loaded?.rows ?? []
  const filtered = Boolean(ticket || severity || provider || mode)

  return (
    <div className="page">
      <header className="page-head">
        <h1>Historique</h1>
        <p>Toutes les analyses enregistrées, les plus récentes d'abord. Sélectionnez une ligne pour voir le ticket.</p>
      </header>

      <div className="filters">
        <label className="field grow">
          Ticket
          <input
            className="input"
            type="search"
            placeholder="Numéro exact, par exemple TKT-0042"
            value={ticket}
            onChange={(e) => setTicket(e.target.value)}
          />
        </label>
        <label className="field">
          Modèle
          <select className="select" value={provider} onChange={(e) => setProvider(e.target.value)}>
            <option value="">Tous</option>
            {Object.keys(providers).map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Profondeur
          <select className="select" value={mode} onChange={(e) => setMode(e.target.value)}>
            <option value="">Toutes</option>
            <option value="rapide">{MODE_LABEL.rapide}</option>
            <option value="complet">{MODE_LABEL.complet}</option>
          </select>
        </label>
      </div>

      <div className="chips" role="group" aria-label="Sévérité" style={{ marginBottom: 20 }}>
        <button type="button" className="chip" aria-pressed={severity === ''} onClick={() => setSeverity('')}>
          Toutes les sévérités
        </button>
        {SEVERITY_FILTERS.map((s) => (
          <button key={s} type="button" className="chip" aria-pressed={severity === s} onClick={() => setSeverity(s)}>
            {severityLabel(s)}
          </button>
        ))}
      </div>

      {loaded?.error && <p className="notice notice-error">{loaded.error}</p>}

      {rows.length === 0 ? (
        <p className="empty">
          {loading
            ? 'Chargement…'
            : filtered
              ? 'Aucune analyse avec ces filtres.'
              : 'Aucun ticket trié pour l’instant. Lancez un tri depuis l’écran Tri.'}
        </p>
      ) : (
        <div className={`table-wrap${loading ? ' stale' : ''}`}>
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Date</th>
                <th scope="col">Ticket</th>
                <th scope="col">Hôte</th>
                <th scope="col">Modèle</th>
                <th scope="col">Profondeur</th>
                <th scope="col">Sévérité</th>
                <th scope="col" className="end">
                  Durée
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const t = tickets.get(r.ticket_id)
                return (
                  <tr
                    key={r.id}
                    className="clickable"
                    tabIndex={0}
                    onClick={() => openTicket(r.ticket_id)}
                    onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), openTicket(r.ticket_id))}
                    aria-label={`${r.ticket_id}, ${severityLabel(r.severity)}, voir le détail`}
                  >
                    <td className="num">{formatDate(r.analysed_at)}</td>
                    <td>
                      <span className="num">{r.ticket_id}</span>
                      <small>{t?.category}</small>
                    </td>
                    <td>{t?.host}</td>
                    <td>{r.provider}</td>
                    <td>{modeLabel(r.mode)}</td>
                    <td>
                      <span className={`badge sev-${r.severity.replace(' ', '-')}`}>{severityLabel(r.severity)}</span>
                    </td>
                    <td className="num end">{r.duration_s} s</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          {rows.length === LIMIT && <p className="results-foot">Seules les {LIMIT} analyses les plus récentes sont affichées.</p>}
        </div>
      )}
    </div>
  )
}
