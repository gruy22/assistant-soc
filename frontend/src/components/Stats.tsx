import { useEffect, useState } from 'react'
import { api, type Stats as StatsData, type StatsGroup } from '../api'
import { useApp } from '../appContext'
import { formatDuration } from '../format'
import { humanizeError, MODE_LABEL, modeLabel, severityLabel } from '../labels'
import { SEVERITY_ORDER } from '../severity'
import { useTooltip } from '../useTooltip'
import { DataTable, SeverityBar, SeverityLegend } from './charts'

type ModeFilter = '' | 'rapide' | 'complet'
type Pair = StatsData['agreement'][number]

const DISAGREEMENTS_SHOWN = 8

const groupKey = (g: { provider: string; mode: string }) => `${g.provider}/${g.mode}`
const share = (n: number, total: number) => (total ? n / total : 0)
const percent = (x: number) => `${Math.round(x * 100)} %`

/** Palier de la grille par catégorie : 0 (aucun HIGH) à 5 (plus de 80 % en HIGH). */
const hotLevel = (x: number) => (x <= 0 ? 0 : Math.min(5, Math.ceil(x * 5)))

/** Indicateurs d'un modèle (pour une profondeur) : ce qui permet de le comparer aux autres. */
interface ModelFacts {
  g: StatsGroup
  high: number // part des tickets classés HIGH
  fp: number | null // part des fausses alertes connues classées HIGH (null : aucune triée)
  fpCount: number
}

const factsOf = (data: StatsData): ModelFacts[] =>
  data.groups.map((g) => {
    const w = data.whitelisted.groups.find((x) => groupKey(x) === groupKey(g))
    return {
      g,
      high: share(g.severities.HIGH ?? 0, g.analysed),
      fp: w ? share(w.severities.HIGH ?? 0, w.analysed) : null,
      fpCount: w?.analysed ?? 0,
    }
  })

/** Index du meilleur (valeur la plus basse) s'il se détache des autres ; sinon -1. */
const bestIndex = (values: (number | null | undefined)[]) => {
  const known = values.filter((v): v is number => v != null)
  if (known.length < 2) return -1
  const min = Math.min(...known)
  return known.filter((v) => v === min).length === 1 ? values.indexOf(min) : -1
}

/** La phrase d'en-tête : ce que les chiffres disent, en une ligne. */
function headline(facts: ModelFacts[], name: (g: StatsGroup) => string): string {
  if (facts.length < 2) return 'Un seul modèle a trié des tickets : lancez un tri avec un autre modèle pour les comparer.'
  const ranked = [...facts].sort((a, b) => (a.fp ?? 2) - (b.fp ?? 2) || a.high - b.high)
  const [a, b] = ranked
  if (a.fp != null && b.fp != null && a.fp < b.fp) {
    return `${name(a.g)} est le plus fiable : il classe ${percent(a.fp)} des fausses alertes connues en HIGH, contre ${percent(b.fp)} pour ${name(b.g)}.`
  }
  if (a.high < b.high) {
    const fpNote = a.fp === 0 && b.fp === 0 ? ' Aucun des deux ne classe de fausse alerte connue en HIGH.' : ''
    return `${name(a.g)} est le plus nuancé : ${percent(a.high)} de ses tickets en HIGH, contre ${percent(b.high)} pour ${name(b.g)}.${fpNote}`
  }
  return 'Les modèles classent les tickets de façon très proche.'
}

/** Tableau de bord : quel modèle croire, quels incidents sont graves, où les modèles divergent. */
export function Stats({ active }: { active: boolean }) {
  const { tickets, openTicket } = useApp()
  const [mode, setMode] = useState<ModeFilter>('')
  const [loaded, setLoaded] = useState<{ key: string; data: StatsData | null; error: string | null } | null>(null)
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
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
  // La profondeur n'est nommée que si plusieurs profondeurs sont affichées ensemble
  const mixed = new Set(data?.groups.map((g) => g.mode)).size > 1
  const name = (g: { provider: string; mode: string }) =>
    mixed ? `${g.provider} (${modeLabel(g.mode).toLowerCase()})` : g.provider
  const facts = data ? factsOf(data) : []
  const bestFp = bestIndex(facts.map((f) => f.fp))
  const bestSpeed = bestIndex(facts.map((f) => f.g.avg_duration_s))

  const toggle = (k: string) =>
    setExpanded((s) => {
      const next = new Set(s)
      if (next.has(k)) next.delete(k)
      else next.add(k)
      return next
    })

  // Catégories : les plus souvent classées HIGH en haut, celles qu'aucun modèle n'a triées en bas
  const maxHigh = (c: StatsData['by_category'][number]) =>
    c.groups.length ? Math.max(...c.groups.map((g) => share(g.severities.HIGH ?? 0, g.analysed))) : -1
  const categories = data ? [...data.by_category].sort((a, b) => maxHigh(b) - maxHigh(a) || b.tickets - a.tickets) : []

  return (
    <div className="page">
      <header className="page-head">
        <h1>Tableau de bord</h1>
        <p>Ce que disent les tris enregistrés : quel modèle croire, quels incidents sont graves, où les modèles divergent.</p>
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
          <p className="insight">{headline(facts, name)}</p>

          <section className="block" aria-labelledby="q-models">
            <h2 id="q-models">Quel modèle croire ?</h2>
            <p className="block-lead">
              Le vrai test : les {data.whitelisted.tickets} tickets autorisés par la DSI sont des fausses alertes connues. Un
              modèle fiable ne les classe pas HIGH, et ne classe pas tout en HIGH.
            </p>
            <div className="model-cards">
              {facts.map((f, i) => (
                <article key={groupKey(f.g)} className="model-card">
                  <header>
                    <h3>{f.g.provider}</h3>
                    <p>
                      {modeLabel(f.g.mode)}, {f.g.model}
                    </p>
                  </header>
                  <dl className="model-metrics">
                    <div className={i === bestFp ? 'is-best' : ''}>
                      <dt>Fausses alertes classées HIGH</dt>
                      <dd>
                        {f.fp == null ? '—' : percent(f.fp)}
                        <small>
                          {f.fp == null ? 'aucune triée' : `sur ${f.fpCount} connues`}
                          {i === bestFp && <span className="best">le plus bas</span>}
                        </small>
                      </dd>
                    </div>
                    <div>
                      <dt>Tickets classés HIGH</dt>
                      <dd>
                        {percent(f.high)}
                        <small>sur {f.g.analysed} triés</small>
                      </dd>
                    </div>
                    <div className={i === bestSpeed ? 'is-best' : ''}>
                      <dt>Temps par ticket</dt>
                      <dd>
                        {formatDuration(f.g.avg_duration_s ?? null)}
                        <small>
                          en moyenne
                          {i === bestSpeed && <span className="best">le plus rapide</span>}
                        </small>
                      </dd>
                    </div>
                  </dl>
                  <div className="model-split">
                    <span className="model-split-label">Répartition des sévérités</span>
                    <SeverityBar severities={f.g.severities} label={`Sévérités, ${name(f.g)}`} bind={bind} tall />
                  </div>
                  <p className="model-coverage">
                    {f.g.analysed} tickets triés sur {total}
                  </p>
                </article>
              ))}
            </div>
            <SeverityLegend present={new Set(data.groups.flatMap((g) => Object.keys(g.severities)))} />
            <DataTable
              head={['Modèle', 'Fausses alertes en HIGH', 'Tickets en HIGH', 'Temps par ticket', 'Tickets triés', ...SEVERITY_ORDER.map(severityLabel)]}
              rows={facts.map((f) => [
                `${f.g.provider}, ${modeLabel(f.g.mode).toLowerCase()}`,
                f.fp == null ? '—' : `${percent(f.fp)} (${f.fpCount})`,
                percent(f.high),
                formatDuration(f.g.avg_duration_s ?? null),
                f.g.analysed,
                ...SEVERITY_ORDER.map((s) => f.g.severities[s] ?? 0),
              ])}
            />
          </section>

          <section className="block" aria-labelledby="q-categories">
            <h2 id="q-categories">Quels incidents sont graves ?</h2>
            <p className="block-lead">
              Part des tickets classés HIGH, par catégorie. Un C2 beaconing devrait être tout rouge, un faux positif de la DSI
              presque vide.
            </p>
            <div className="table-wrap">
              <table className="hot-grid">
                <caption className="sr-only">Part des tickets classés HIGH par catégorie et par modèle</caption>
                <thead>
                  <tr>
                    <th scope="col">Catégorie</th>
                    {data.groups.map((g) => (
                      <th key={groupKey(g)} scope="col">
                        {g.provider}
                        {mixed && <small>{modeLabel(g.mode)}</small>}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {categories.map((c) => (
                    <tr key={c.category}>
                      <th scope="row">
                        {c.category}
                        <small>{c.tickets} tickets</small>
                      </th>
                      {data.groups.map((g) => {
                        const cg = c.groups.find((x) => groupKey(x) === groupKey(g))
                        if (!cg) {
                          return (
                            <td key={groupKey(g)} className="hot-none">
                              <span aria-hidden="true">—</span>
                              <span className="sr-only">pas encore trié</span>
                            </td>
                          )
                        }
                        const x = share(cg.severities.HIGH ?? 0, cg.analysed)
                        const detail = SEVERITY_ORDER.filter((s) => cg.severities[s])
                          .map((s) => `${severityLabel(s)} ${cg.severities[s]}`)
                          .join(', ')
                        return (
                          <td
                            key={groupKey(g)}
                            className={`hot hot-${hotLevel(x)}`}
                            {...bind(`${c.category}, ${name(g)} : ${detail}`)}
                          >
                            <b>{percent(x)}</b>
                            <small>sur {cg.analysed}</small>
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="hot-scale" aria-hidden="true">
              <span>0 %</span>
              {[0, 1, 2, 3, 4, 5].map((l) => (
                <i key={l} className={`hot-${l}`} />
              ))}
              <span>100 % classés HIGH</span>
            </div>
            <DataTable
              head={['Catégorie et modèle', ...SEVERITY_ORDER.map(severityLabel), 'Total']}
              rows={data.by_category.flatMap((c) =>
                c.groups.map((g) => [
                  `${c.category}, ${g.provider}, ${modeLabel(g.mode).toLowerCase()}`,
                  ...SEVERITY_ORDER.map((s) => g.severities[s] ?? 0),
                  g.analysed,
                ]),
              )}
            />
          </section>

          <section className="block" aria-labelledby="q-agreement">
            <h2 id="q-agreement">Où les modèles ne sont-ils pas d'accord ?</h2>
            <p className="block-lead">
              Sur les tickets triés par deux modèles avec la même profondeur. Les désaccords sont les tickets à revoir à la main,
              les plus grands écarts d'abord.
            </p>
            {data.agreement.length === 0 ? (
              <p className="muted">Aucun ticket n'a encore été trié par deux modèles avec la même profondeur.</p>
            ) : (
              <div className="agreements">
                {data.agreement.map((p) => (
                  <Agreement
                    key={`${p.a}-${p.b}-${p.mode}`}
                    p={p}
                    mixed={mixed}
                    open={expanded.has(`${p.a}-${p.b}-${p.mode}`)}
                    onToggle={() => toggle(`${p.a}-${p.b}-${p.mode}`)}
                    category={(id) => tickets.get(id)?.category}
                    onOpen={openTicket}
                  />
                ))}
              </div>
            )}
          </section>
        </div>
      )}
      {tooltip}
    </div>
  )
}

function Agreement({
  p,
  mixed,
  open,
  onToggle,
  category,
  onOpen,
}: {
  p: Pair
  mixed: boolean
  open: boolean
  onToggle: () => void
  category: (id: string) => string | undefined
  onOpen: (id: string) => void
}) {
  const list = p.disagreements ?? []
  const shown = open ? list : list.slice(0, DISAGREEMENTS_SHOWN)
  const agree = share(p.same, p.common)
  // Sévérités présentes en ligne ou en colonne du tableau croisé
  const rowsSev = SEVERITY_ORDER.filter((s) => p.matrix[s] || Object.values(p.matrix).some((row) => row[s]))
  return (
    <div className="agreement">
      <div className="agreement-head">
        <h3>
          {p.a} et {p.b}
          {mixed && <small>{modeLabel(p.mode)}</small>}
        </h3>
        <p className="agree-figure">
          {percent(agree)} <small>d'accord</small>
        </p>
      </div>
      <div className="agree-bar" role="img" aria-label={`${p.same} tickets en accord, ${p.common - p.same} en désaccord`}>
        <span className="agree-yes" style={{ flexGrow: p.same }} />
        <span className="agree-no" style={{ flexGrow: p.common - p.same }} />
      </div>
      <p className="agree-caption">
        {p.same} tickets en accord, <strong>{p.common - p.same} à revoir</strong> sur {p.common} triés par les deux
      </p>

      {list.length > 0 && (
        <ul className="disagreements">
          {shown.map((d) => (
            <li key={d.ticket_id}>
              <button type="button" className="disagreement" onClick={() => onOpen(d.ticket_id)}>
                <span className="ticket-id num">{d.ticket_id}</span>
                <span className="cat">{category(d.ticket_id) ?? 'Ticket'}</span>
                <span className="verdicts">
                  <span className="verdict">
                    <span className="who">{p.a}</span>
                    <span className={`badge sev-${d.a.replace(' ', '-')}`}>{severityLabel(d.a)}</span>
                  </span>
                  <span className="verdict">
                    <span className="who">{p.b}</span>
                    <span className={`badge sev-${d.b.replace(' ', '-')}`}>{severityLabel(d.b)}</span>
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {list.length > DISAGREEMENTS_SHOWN && (
        <button type="button" className="btn btn-quiet more" aria-expanded={open} onClick={onToggle}>
          {open ? 'Afficher moins' : `Afficher les ${list.length} tickets à revoir`}
        </button>
      )}

      <DataTable
        head={[`${p.a} (lignes) / ${p.b} (colonnes)`, ...rowsSev.map(severityLabel)]}
        rows={rowsSev.map((r) => [severityLabel(r), ...rowsSev.map((c) => p.matrix[r]?.[c] ?? 0)])}
      />
    </div>
  )
}
