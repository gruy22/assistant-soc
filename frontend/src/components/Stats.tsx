import { useEffect, useState } from 'react'
import { api, type Stats as StatsData, type StatsGroup } from '../api'
import { formatDuration } from '../format'
import { humanizeError, MODE_LABEL, modeLabel, severityLabel } from '../labels'
import { pct, SEVERITY_ORDER } from '../severity'
import { useTooltip } from '../useTooltip'
import { DataTable, HBars, Meter, SeverityBar, SeverityLegend } from './charts'

type ModeFilter = '' | 'rapide' | 'complet'

/** Nom d'un groupe en texte (infobulles, vue tableau) : « gemini, sévérité seule ». */
const groupText = (g: { provider: string; mode: string }) => `${g.provider}, ${modeLabel(g.mode).toLowerCase()}`
const groupKey = (g: { provider: string; mode: string }) => `${g.provider}/${g.mode}`

/** Libellé d'une ligne de graphique : le modèle, et la profondeur en dessous. */
function GroupLabel({ g, note }: { g: { provider: string; mode: string }; note?: string }) {
  return (
    <span className="row-label">
      {g.provider}
      <small>{note ?? modeLabel(g.mode)}</small>
    </span>
  )
}

/** Sévérités présentes dans un ensemble de groupes (la légende ne liste que celles-là). */
const presentIn = (groups: StatsGroup[]) =>
  new Set(groups.flatMap((g) => Object.keys(g.severities).filter((s) => g.severities[s] > 0)))

const SEVERITY_HEAD = SEVERITY_ORDER.map(severityLabel)

/** Lignes de la vue tableau : modèle, puis nombre par sévérité, puis total. */
const severityRows = (groups: StatsGroup[], name: (g: StatsGroup) => string = groupText) =>
  groups.map((g) => [name(g), ...SEVERITY_ORDER.map((s) => g.severities[s] ?? 0), g.analysed])

/** Classe de la case du tableau croisé : 5 paliers d'une même teinte. */
const heatClass = (n: number, max: number) => (n ? `heat-${Math.min(5, Math.ceil((n / max) * 5))}` : 'heat-0')

/** Statistiques sur la base des analyses (dernière analyse de chaque ticket par modèle et profondeur). */
export function Stats({ active }: { active: boolean }) {
  const [mode, setMode] = useState<ModeFilter>('')
  const [loaded, setLoaded] = useState<{ key: string; data: StatsData | null; error: string | null } | null>(null)
  const { bind, node: tooltip } = useTooltip()

  const key = mode
  const loading = active && loaded?.key !== key

  // Rechargé à chaque affichage de l'écran et à chaque changement de filtre
  useEffect(() => {
    if (!active) return
    let current = true
    api.stats(key as ModeFilter).then(
      (data) => current && setLoaded({ key, data, error: null }),
      (e: Error) => current && setLoaded({ key, data: null, error: humanizeError(e.message) }),
    )
    return () => {
      current = false
    }
  }, [active, key])

  const data = loaded?.data
  const total = data?.tickets_total ?? 0

  return (
    <div className="page">
      <header className="page-head">
        <h1>Tableau de bord</h1>
        <p>
          Ce que disent les tris enregistrés : avancement, sévérités, fausses alertes et accord entre modèles. Chaque
          ticket compte une fois par modèle et par profondeur, selon sa dernière analyse.
        </p>
      </header>

      <div className="filters">
        <label className="field">
          Profondeur
          <select className="select" value={mode} onChange={(e) => setMode(e.target.value as ModeFilter)}>
            <option value="">Toutes</option>
            <option value="rapide">{MODE_LABEL.rapide}</option>
            <option value="complet">{MODE_LABEL.complet}</option>
          </select>
        </label>
      </div>

      {loaded?.error && <p className="notice notice-error">{loaded.error}</p>}

      {data && data.groups.length === 0 && (
        <p className="empty">Aucun tri enregistré pour ce filtre. Lancez un tri depuis l'écran Tri.</p>
      )}

      {data && data.groups.length > 0 && (
        // Pendant un rechargement, l'affichage précédent reste visible, atténué (pas de saut)
        <div className={loading ? 'stale' : ''}>
          <div className="tiles">
            <div className="tile">
              <span className="tile-label">Tickets triés</span>
              <span className="tile-value">
                {data.overview.tickets_analysed} <small>sur {total}</small>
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

          <section className="block">
            <h2>Sévérités par modèle</h2>
            <p className="block-lead">Un modèle qui classe presque tout en HIGH noie les vraies urgences.</p>
            <SeverityLegend present={presentIn(data.groups)} />
            <div className="rows">
              {data.groups.map((g) => (
                <div key={groupKey(g)} className="row-chart">
                  <GroupLabel g={g} note={`${modeLabel(g.mode)}, ${g.analysed} tickets`} />
                  <SeverityBar severities={g.severities} label={groupText(g)} bind={bind} tall />
                </div>
              ))}
            </div>
            <DataTable head={['Modèle', ...SEVERITY_HEAD, 'Total']} rows={severityRows(data.groups)} />
          </section>

          <section className="block">
            <h2>Fausses alertes</h2>
            <p className="block-lead">
              {data.whitelisted.tickets} tickets sont autorisés par la DSI : ce sont des faux positifs connus. Un modèle
              fiable ne les classe pas HIGH.
            </p>
            {data.whitelisted.groups.length === 0 ? (
              <p className="muted">Aucun de ces tickets n'a encore été trié.</p>
            ) : (
              <>
                <SeverityLegend present={presentIn(data.whitelisted.groups)} />
                <div className="rows">
                  {data.whitelisted.groups.map((g) => (
                    <div key={groupKey(g)} className="row-chart">
                      <GroupLabel
                        g={g}
                        note={`${pct(g.severities.HIGH ?? 0, g.analysed)} % en HIGH sur ${g.analysed}`}
                      />
                      <SeverityBar severities={g.severities} label={`Faux positifs, ${groupText(g)}`} bind={bind} tall />
                    </div>
                  ))}
                </div>
                <DataTable head={['Modèle', ...SEVERITY_HEAD, 'Total']} rows={severityRows(data.whitelisted.groups)} />
              </>
            )}
          </section>

          <section className="block">
            <h2>Sévérité par catégorie de ticket</h2>
            <p className="block-lead">Vérifiez que le classement a du sens : un C2 beaconing devrait être grave.</p>
            <SeverityLegend present={presentIn(data.by_category.flatMap((c) => c.groups))} />
            <div className="table-wrap">
              <table className="cat-table">
                <thead>
                  <tr>
                    <th scope="col">Catégorie</th>
                    {data.groups.map((g) => (
                      <th key={groupKey(g)} scope="col">
                        {g.provider}
                        <small>{modeLabel(g.mode)}</small>
                      </th>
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
                        const cg = c.groups.find((x) => groupKey(x) === groupKey(g))
                        return (
                          <td key={groupKey(g)} className="cat-cell">
                            {cg ? (
                              <>
                                <SeverityBar severities={cg.severities} label={`${c.category}, ${groupText(g)}`} bind={bind} />
                                <small>
                                  {cg.analysed} trié{cg.analysed > 1 ? 's' : ''}
                                </small>
                              </>
                            ) : (
                              <small className="muted">Pas encore trié</small>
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
              head={['Catégorie et modèle', ...SEVERITY_HEAD, 'Total']}
              rows={data.by_category.flatMap((c) => severityRows(c.groups, (g) => `${c.category}, ${groupText(g)}`))}
            />
          </section>

          <section className="block">
            <h2>Accord entre modèles</h2>
            <p className="block-lead">Sur les tickets triés par deux modèles avec la même profondeur : donnent-ils la même sévérité ?</p>
            {data.agreement.length === 0 ? (
              <p className="muted">Aucun ticket n'a encore été trié par deux modèles avec la même profondeur.</p>
            ) : (
              <div className="agreements">
                {data.agreement.map((p) => {
                  const rowsSev = SEVERITY_ORDER.filter((s) => p.matrix[s])
                  const colsSev = SEVERITY_ORDER.filter((s) => rowsSev.some((r) => p.matrix[r]?.[s]))
                  const max = Math.max(...rowsSev.flatMap((r) => colsSev.map((c) => p.matrix[r]?.[c] ?? 0)))
                  return (
                    <div key={`${p.a}-${p.b}-${p.mode}`} className="agreement">
                      <h3>
                        {p.a} et {p.b}
                        <small>{modeLabel(p.mode)}</small>
                      </h3>
                      <p className="agree-figure">
                        {pct(p.same, p.common)} % <small>d'accord sur {p.common} tickets communs</small>
                      </p>
                      <div className="table-wrap">
                        <table className="matrix">
                          <caption className="sr-only">
                            Sévérités données par {p.a} (lignes) et par {p.b} (colonnes)
                          </caption>
                          <thead>
                            <tr>
                              <th scope="col">
                                {p.a} en ligne, {p.b} en colonne
                              </th>
                              {colsSev.map((c) => (
                                <th key={c} scope="col">
                                  {severityLabel(c)}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {rowsSev.map((r) => (
                              <tr key={r}>
                                <th scope="row">{severityLabel(r)}</th>
                                {colsSev.map((c) => {
                                  const n = p.matrix[r]?.[c] ?? 0
                                  return (
                                    <td
                                      key={c}
                                      className={`${heatClass(n, max)}${r === c ? ' diag' : ''}`}
                                      {...bind(`${p.a} ${severityLabel(r)}, ${p.b} ${severityLabel(c)} : ${n} ticket(s)`)}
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
          </section>

          <section className="block">
            <h2>Vitesse</h2>
            <p className="block-lead">Durée moyenne d'une analyse, par modèle et par profondeur.</p>
            <HBars rows={data.groups.map((g) => ({ label: groupText(g), value: g.avg_duration_s ?? 0 }))} unit="s" bind={bind} />
          </section>

          <section className="block">
            <h2>Avancement par modèle</h2>
            <div className="rows">
              {data.groups.map((g) => (
                <div key={groupKey(g)} className="row-chart">
                  <GroupLabel g={g} />
                  <Meter value={g.analysed} max={total} label={`${groupText(g)} : ${g.analysed} tickets triés sur ${total}`} bind={bind} />
                  <span className="row-value">
                    {g.analysed} sur {total}
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
      {tooltip}
    </div>
  )
}
