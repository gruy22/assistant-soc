import { Fragment, useEffect, useState } from 'react'
import { api, type Analysis, type Providers } from '../api'
import { formatDate } from '../format'
import { FormattedText } from './FormattedText'

const LIMIT = 200

/** Analyses enregistrées en base, les plus récentes d'abord. */
export function Results({ providers, active }: { providers: Providers; active: boolean }) {
  const [ticket, setTicket] = useState('')
  const [provider, setProvider] = useState('')
  const [mode, setMode] = useState('')
  const [reload, setReload] = useState(0) // incrémenté par « Actualiser »
  const [loaded, setLoaded] = useState<{ key: string; rows: Analysis[]; error: string | null } | null>(null)
  const [openId, setOpenId] = useState<number | null>(null)

  const filters = { ticket_id: ticket.trim().toUpperCase(), provider, mode, limit: LIMIT }
  // Une requête par combinaison de filtres (et par clic sur « Actualiser »)
  const key = JSON.stringify([filters, reload])
  const loading = active && loaded?.key !== key

  // Rechargé à l'affichage de l'écran et à chaque changement de filtre
  useEffect(() => {
    if (!active) return
    let current = true
    const [f] = JSON.parse(key) as [typeof filters]
    api.analyses(f).then(
      (rows) => current && setLoaded({ key, rows, error: null }),
      (e: Error) => current && setLoaded({ key, rows: [], error: e.message }),
    )
    return () => {
      current = false
    }
  }, [active, key])

  const rows = loaded?.rows ?? []
  const toggle = (id: number) => setOpenId(openId === id ? null : id)

  return (
    <section className="page">
      <h2>Résultats enregistrés</h2>
      <p className="lead">
        Analyses conservées en base, les plus récentes d'abord ({LIMIT} au maximum). Clique une ligne pour lire la réponse
        complète.
      </p>

      <div className="filters">
        <input
          type="search"
          placeholder="Ticket exact (ex. TKT-0042)"
          value={ticket}
          onChange={(e) => setTicket(e.target.value)}
          aria-label="Filtrer par ticket"
        />
        <select value={provider} onChange={(e) => setProvider(e.target.value)} aria-label="Filtrer par modèle">
          <option value="">Tous les modèles</option>
          {Object.keys(providers).map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
        <select value={mode} onChange={(e) => setMode(e.target.value)} aria-label="Filtrer par mode">
          <option value="">Tous les modes</option>
          <option value="rapide">rapide</option>
          <option value="complet">complet</option>
        </select>
        <button type="button" className="ghost" onClick={() => setReload((n) => n + 1)} disabled={loading}>
          {loading ? 'Chargement…' : 'Actualiser'}
        </button>
      </div>

      {loaded?.error && <p className="banner-error">{loaded.error}</p>}

      {rows.length === 0 ? (
        <p className="empty">{loading ? 'Chargement…' : 'Aucune analyse ne correspond.'}</p>
      ) : (
        <div className="table-wrap">
          <table className="results">
            <thead>
              <tr>
                <th>Date</th>
                <th>Ticket</th>
                <th>Modèle</th>
                <th>Mode</th>
                <th>Sévérité</th>
                <th className="num">Durée</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <Fragment key={r.id}>
                  <tr
                    className={`row${openId === r.id ? ' open' : ''}`}
                    onClick={() => toggle(r.id)}
                    tabIndex={0}
                    onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && toggle(r.id)}
                  >
                    <td>{formatDate(r.analysed_at)}</td>
                    <td>{r.ticket_id}</td>
                    <td>
                      {r.provider} <small>{r.model}</small>
                    </td>
                    <td>{r.mode}</td>
                    <td>
                      <span className={`badge sev-${r.severity.replace(' ', '-')}`}>{r.severity}</span>
                    </td>
                    <td className="num">{r.duration_s} s</td>
                  </tr>
                  {openId === r.id && (
                    <tr className="detail">
                      <td colSpan={6}>
                        <FormattedText text={r.answer} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
