import { useEffect, useState } from 'react'
import { api, type Stats as StatsData, type StatsGroup } from '../api'
import { formatDuration } from '../format'
import { pct, SEVERITY_ORDER } from '../severity'
import { useTooltip } from '../useTooltip'
import { DataTable, HBars, Meter, SeverityBar, SeverityLegend } from './charts'

type ModeFilter = '' | 'rapide' | 'complet'

const groupName = (g: { provider: string; mode: string }) => `${g.provider} · ${g.mode}`

/** Sévérités présentes dans un ensemble de groupes (la légende ne liste que celles-là). */
const presentIn = (groups: StatsGroup[]) =>
  new Set(groups.flatMap((g) => Object.keys(g.severities).filter((s) => g.severities[s] > 0)))

/** Lignes de la vue tableau : modèle, puis nombre par sévérité, puis total. */
const severityRows = (groups: StatsGroup[], name: (g: StatsGroup) => string = groupName) =>
  groups.map((g) => [name(g), ...SEVERITY_ORDER.map((s) => g.severities[s] ?? 0), g.analysed])

/** Classe de la case du tableau croisé : 6 paliers d'une même teinte, du plus clair au plus foncé. */
const heatClass = (n: number, max: number) => (n ? `heat-${Math.min(5, Math.ceil((n / max) * 5))}` : 'heat-0')

/** Statistiques sur la base des analyses (dernière analyse de chaque ticket par modèle et mode). */
export function Stats({ active }: { active: boolean }) {
  const [mode, setMode] = useState<ModeFilter>('')
  const [reload, setReload] = useState(0)
  const [loaded, setLoaded] = useState<{ key: string; data: StatsData | null; error: string | null } | null>(null)
  const { bind, node: tooltip } = useTooltip()

  const key = `${mode}|${reload}`
  const loading = active && loaded?.key !== key

  useEffect(() => {
    if (!active) return
    let current = true
    const [m] = key.split('|') as [ModeFilter]
    api.stats(m).then(
      (data) => current && setLoaded({ key, data, error: null }),
      (e: Error) => current && setLoaded({ key, data: null, error: e.message }),
    )
    return () => {
      current = false
    }
  }, [active, key])

  const data = loaded?.data
  const total = data?.tickets_total ?? 0

  return (
    <section className="page stats-page">
      <h2>Statistiques</h2>
      <p className="lead">
        Calculées sur la base de cet environnement, à partir de la dernière analyse de chaque ticket pour chaque modèle
        et chaque mode. Survole une barre pour le détail ; « Voir les données » donne les chiffres exacts.
      </p>

      <div className="filters">
        <select value={mode} onChange={(e) => setMode(e.target.value as ModeFilter)} aria-label="Mode d'analyse">
          <option value="">Modes rapide et complet</option>
          <option value="rapide">Mode rapide</option>
          <option value="complet">Mode complet</option>
        </select>
        <button type="button" className="ghost" onClick={() => setReload((n) => n + 1)} disabled={loading}>
          {loading ? 'Chargement…' : 'Actualiser'}
        </button>
      </div>

      {loaded?.error && <p className="banner-error">{loaded.error}</p>}

      {data && data.groups.length === 0 && (
        <p className="empty">Aucune analyse en base pour ce filtre : lance une analyse depuis l'écran « Analyse des tickets ».</p>
      )}

      {data && data.groups.length > 0 && (
        // Pendant un rechargement, l'affichage précédent reste visible, atténué (pas de saut)
        <div className={loading ? 'stale' : ''}>
          <div className="tiles">
            <div className="tile">
              <span className="tile-label">Tickets analysés</span>
              <span className="tile-value">
                {data.overview.tickets_analysed} <small>/ {total}</small>
              </span>
              <span className="tile-note">par au moins un modèle</span>
            </div>
            <div className="tile">
              <span className="tile-label">Analyses enregistrées</span>
              <span className="tile-value">{data.overview.analyses_total}</span>
              <span className="tile-note">réanalyses comprises</span>
            </div>
            <div className="tile">
              <span className="tile-label">Classées HIGH</span>
              <span className="tile-value">
                {data.overview.high_share == null ? '—' : `${Math.round(data.overview.high_share * 100)} %`}
              </span>
              <span className="tile-note">des dernières analyses</span>
            </div>
            <div className="tile">
              <span className="tile-label">Durée moyenne</span>
              <span className="tile-value">{formatDuration(data.overview.avg_duration_s)}</span>
              <span className="tile-note">par analyse</span>
            </div>
          </div>

          <article className="card">
            <h3>Avancement par modèle</h3>
            <div className="rows">
              {data.groups.map((g) => (
                <div key={groupName(g)} className="row-chart">
                  <span className="row-label">
                    {groupName(g)} <small>{g.model}</small>
                  </span>
                  <Meter value={g.analysed} max={total} label={`${groupName(g)} : ${g.analysed} / ${total} tickets`} bind={bind} />
                  <span className="row-value">
                    {g.analysed} / {total}
                  </span>
                </div>
              ))}
            </div>
          </article>

          <article className="card">
            <h3>Répartition des sévérités par modèle</h3>
            <SeverityLegend present={presentIn(data.groups)} />
            <div className="rows">
              {data.groups.map((g) => (
                <div key={groupName(g)} className="row-chart">
                  <span className="row-label">
                    {groupName(g)} <small>{g.analysed} tickets</small>
                  </span>
                  <SeverityBar severities={g.severities} label={groupName(g)} bind={bind} tall />
                </div>
              ))}
            </div>
            <DataTable head={['Modèle', ...SEVERITY_ORDER, 'Total']} rows={severityRows(data.groups)} />
          </article>

          <article className="card">
            <h3>Faux positifs connus</h3>
            <p className="card-lead">
              {data.whitelisted.tickets} tickets sont marqués « autorisé par la DSI ». Un modèle qui les classe HIGH génère
              de fausses alertes.
            </p>
            {data.whitelisted.groups.length === 0 ? (
              <p className="muted">Aucun de ces tickets n'a encore été analysé.</p>
            ) : (
              <>
                <SeverityLegend present={presentIn(data.whitelisted.groups)} />
                <div className="rows">
                  {data.whitelisted.groups.map((g) => (
                    <div key={groupName(g)} className="row-chart">
                      <span className="row-label">
                        {groupName(g)}{' '}
                        <small>
                          {pct(g.severities.HIGH ?? 0, g.analysed)} % en HIGH sur {g.analysed}
                        </small>
                      </span>
                      <SeverityBar severities={g.severities} label={`Faux positifs, ${groupName(g)}`} bind={bind} tall />
                    </div>
                  ))}
                </div>
                <DataTable head={['Modèle', ...SEVERITY_ORDER, 'Total']} rows={severityRows(data.whitelisted.groups)} />
              </>
            )}
          </article>

          <article className="card">
            <h3>Sévérité par catégorie de ticket</h3>
            <SeverityLegend present={presentIn(data.by_category.flatMap((c) => c.groups))} />
            <div className="table-wrap">
              <table className="cat-table">
                <thead>
                  <tr>
                    <th>Catégorie</th>
                    {data.groups.map((g) => (
                      <th key={groupName(g)}>{groupName(g)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.by_category.map((c) => (
                    <tr key={c.category}>
                      <td>
                        {c.category} <small>{c.tickets} tickets</small>
                      </td>
                      {data.groups.map((g) => {
                        const cg = c.groups.find((x) => groupName(x) === groupName(g))
                        return (
                          <td key={groupName(g)} className="cat-cell">
                            {cg ? (
                              <>
                                <SeverityBar severities={cg.severities} label={`${c.category}, ${groupName(g)}`} bind={bind} />
                                <small>
                                  {cg.analysed} analysé{cg.analysed > 1 ? 's' : ''}
                                </small>
                              </>
                            ) : (
                              <small className="muted">—</small>
                            )}
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <DataTable
              head={['Catégorie · modèle', ...SEVERITY_ORDER, 'Total']}
              rows={data.by_category.flatMap((c) => severityRows(c.groups, (g) => `${c.category} · ${groupName(g)}`))}
            />
          </article>

          <article className="card">
            <h3>Accord entre modèles</h3>
            <p className="card-lead">Sur les tickets analysés par deux modèles dans le même mode : donnent-ils la même sévérité ?</p>
            {data.agreement.length === 0 ? (
              <p className="muted">Aucun ticket n'a encore été analysé par deux modèles dans le même mode.</p>
            ) : (
              <div className="agreements">
                {data.agreement.map((p) => {
                  const rowsSev = SEVERITY_ORDER.filter((s) => p.matrix[s])
                  const colsSev = SEVERITY_ORDER.filter((s) => rowsSev.some((r) => p.matrix[r]?.[s]))
                  const max = Math.max(...rowsSev.flatMap((r) => colsSev.map((c) => p.matrix[r]?.[c] ?? 0)))
                  return (
                    <div key={`${p.a}-${p.b}-${p.mode}`} className="agreement">
                      <h4>
                        {p.a} et {p.b} <small>mode {p.mode}</small>
                      </h4>
                      <p className="agree-figure">
                        {pct(p.same, p.common)} % <small>d'accord · {p.same} / {p.common} tickets communs</small>
                      </p>
                      <div className="table-wrap">
                        <table className="matrix" aria-label={`Tableau croisé ${p.a} (lignes) et ${p.b} (colonnes)`}>
                          <thead>
                            <tr>
                              <th>
                                {p.a} ↓ · {p.b} →
                              </th>
                              {colsSev.map((c) => (
                                <th key={c}>{c}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {rowsSev.map((r) => (
                              <tr key={r}>
                                <th>{r}</th>
                                {colsSev.map((c) => {
                                  const n = p.matrix[r]?.[c] ?? 0
                                  return (
                                    <td
                                      key={c}
                                      className={`${heatClass(n, max)}${r === c ? ' diag' : ''}`}
                                      {...bind(`${p.a} ${r}, ${p.b} ${c} : ${n} ticket(s)`)}
                                    >
                                      {n}
                                    </td>
                                  )
                                })}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </article>

          <article className="card">
            <h3>Vitesse</h3>
            <p className="card-lead">Durée moyenne d'une analyse, par modèle et par mode.</p>
            <HBars
              rows={data.groups.map((g) => ({ label: groupName(g), value: g.avg_duration_s ?? 0 }))}
              unit="s"
              bind={bind}
            />
          </article>
        </div>
      )}
      {tooltip}
    </section>
  )
}
