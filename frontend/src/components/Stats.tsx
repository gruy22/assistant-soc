import { useEffect, useState } from 'react'
import { api, type Stats as StatsData, type StatsGroup } from '../api'
import { useApp } from '../appContext'
import { formatDuration } from '../format'
import { humanizeError, MODE_LABEL, modeLabel, severityLabel } from '../labels'
import { SEVERITY_ORDER } from '../severity'
import { useTooltip } from '../useTooltip'
import { DataTable, Donut, Dumbbell, Gauge, SeverityLegend, type DumbbellRow } from './charts'

type ModeFilter = '' | 'rapide' | 'complet'
type Pair = StatsData['agreement'][number]

const DISAGREEMENTS_SHOWN = 6
const MODES: { value: ModeFilter; label: string }[] = [
  { value: '', label: 'Toutes' },
  { value: 'rapide', label: MODE_LABEL.rapide },
  { value: 'complet', label: MODE_LABEL.complet },
]

const groupKey = (g: { provider: string; mode: string }) => `${g.provider}/${g.mode}`
const share = (n: number, total: number) => (total ? n / total : 0)
const percent = (x: number) => `${Math.round(x * 100)} %`
const mean = (points: { value: number }[]) => (points.length ? points.reduce((a, p) => a + p.value, 0) / points.length : -1)

/** Indicateurs d'un modèle (pour une profondeur) : ce qui permet de le comparer aux autres. */
interface ModelFacts {
  g: StatsGroup
  high: number // part des tickets classés HIGH
  fp: number | null // part des fausses alertes connues classées HIGH (null : aucune triée)
  fpHigh: number
  fpCount: number
}

const factsOf = (data: StatsData): ModelFacts[] =>
  data.groups.map((g) => {
    const w = data.whitelisted.groups.find((x) => groupKey(x) === groupKey(g))
    return {
      g,
      high: share(g.severities.HIGH ?? 0, g.analysed),
      fp: w ? share(w.severities.HIGH ?? 0, w.analysed) : null,
      fpHigh: w?.severities.HIGH ?? 0,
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
    return `${name(a.g)} est le plus fiable : ${percent(a.fp)} des fausses alertes connues classées HIGH, contre ${percent(b.fp)} pour ${name(b.g)}.`
  }
  if (a.high < b.high) {
    const fpNote = a.fp === 0 && b.fp === 0 ? ' Aucun ne classe de fausse alerte connue en HIGH.' : ''
    return `${name(a.g)} est le plus nuancé : ${percent(a.high)} de ses tickets en HIGH, contre ${percent(b.high)} pour ${name(b.g)}.${fpNote}`
  }
  return 'Les modèles classent les tickets de façon très proche.'
}

/** Tableau de bord : quel modèle croire, quels incidents sont graves, où les modèles divergent. */
export function Stats({ active }: { active: boolean }) {
  const { providers, tickets, openTicket } = useApp()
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
  // La couleur suit le modèle (ordre fixe de l'API), jamais son rang dans l'affichage
  const order = Object.keys(providers)
  const slot = (provider: string) => (Math.max(0, order.indexOf(provider)) % 3) + 1
  // La profondeur n'est nommée que si plusieurs profondeurs sont affichées ensemble
  const mixed = new Set(data?.groups.map((g) => g.mode)).size > 1
  const name = (g: { provider: string; mode: string }) =>
    mixed ? `${g.provider} (${modeLabel(g.mode).toLowerCase()})` : g.provider
  const facts = data ? factsOf(data) : []
  const bestFp = bestIndex(facts.map((f) => f.fp))
  const bestSpeed = bestIndex(facts.map((f) => f.g.avg_duration_s))
  const bestPair = data?.agreement.length ? [...data.agreement].sort((a, b) => b.common - a.common)[0] : null

  const toggle = (k: string) =>
    setExpanded((s) => {
      const next = new Set(s)
      if (next.has(k)) next.delete(k)
      else next.add(k)
      return next
    })

  // Catégories : les plus souvent classées HIGH en haut, celles qu'aucun modèle n'a triées en bas
  const categoryRows: DumbbellRow[] = data
    ? data.by_category
        .map((c) => ({
          label: c.category,
          note: `${c.tickets} tickets`,
          points: data.groups
            .map((g) => {
              const cg = c.groups.find((x) => groupKey(x) === groupKey(g))
              return cg
                ? {
                    key: groupKey(g),
                    name: name(g),
                    slot: slot(g.provider),
                    hollow: mixed && g.mode === 'complet',
                    value: share(cg.severities.HIGH ?? 0, cg.analysed),
                    n: cg.analysed,
                  }
                : null
            })
            .filter((p) => p != null),
        }))
        // Les catégories jugées les plus graves en haut (moyenne des modèles), puis les autres
        .sort((a, b) => mean(b.points) - mean(a.points) || a.label.localeCompare(b.label))
    : []

  return (
    <div className="page dash">
      <header className="dash-head">
        <div>
          <h1>Tableau de bord</h1>
          <p>Quel modèle croire, quels incidents sont graves, où les modèles divergent.</p>
        </div>
        <div className="segmented" role="group" aria-label="Profondeur d'analyse">
          {MODES.map((m) => (
            <button key={m.value} type="button" aria-pressed={mode === m.value} onClick={() => setMode(m.value)}>
              {m.label}
            </button>
          ))}
        </div>
      </header>

      {loaded?.error && <p className="notice notice-error">{loaded.error}</p>}

      {data && data.groups.length === 0 && (
        <p className="empty">Aucun tri enregistré pour ce filtre. Lancez un tri depuis l'écran Tri.</p>
      )}

      {data && data.groups.length > 0 && (
        // Pendant un rechargement, l'affichage précédent reste visible, atténué (pas de saut)
        <div className={`dash-body${loading ? ' stale' : ''}`} key={key}>
          <section className="dash-hero" aria-label="Synthèse">
            <p className="dash-insight">{headline(facts, name)}</p>
            <dl className="dash-kpis">
              <div>
                <dt>Tickets triés</dt>
                <dd>
                  {data.overview.tickets_analysed}
                  <small> / {total}</small>
                </dd>
                <div className="kpi-meter" aria-hidden="true">
                  <span style={{ width: `${share(data.overview.tickets_analysed, total) * 100}%` }} />
                </div>
              </div>
              <div>
                <dt>Modèles comparés</dt>
                <dd>{new Set(data.groups.map((g) => g.provider)).size}</dd>
              </div>
              <div>
                <dt>Accord entre modèles</dt>
                <dd>{bestPair ? percent(share(bestPair.same, bestPair.common)) : '—'}</dd>
              </div>
            </dl>
          </section>

          <section className="dash-section" aria-labelledby="q-models">
            <div className="dash-section-head">
              <h2 id="q-models">Quel modèle croire ?</h2>
              <p>
                Les {data.whitelisted.tickets} tickets autorisés par la DSI sont des fausses alertes connues : un modèle fiable
                ne les classe pas HIGH, et ne classe pas tout en HIGH.
              </p>
            </div>
            <div className="model-cards">
              {facts.map((f, i) => (
                <article key={groupKey(f.g)} className={`model-card model-${slot(f.g.provider)}`}>
                  <header>
                    <span className={`model-dot model-${slot(f.g.provider)}`} aria-hidden="true" />
                    <div>
                      <h3>{f.g.provider}</h3>
                      <p>
                        {modeLabel(f.g.mode)}, {f.g.model}
                      </p>
                    </div>
                  </header>
                  <div className="model-body">
                    <Donut
                      severities={f.g.severities}
                      label={`Sévérités données par ${name(f.g)}`}
                      value={percent(f.high)}
                      caption="en HIGH"
                    />
                    <dl className="model-metrics">
                      <div className={i === bestFp ? 'is-best' : ''}>
                        <dt>Fausses alertes en HIGH</dt>
                        <dd>
                          {f.fp == null ? '—' : f.fpHigh}
                          {f.fp != null && <small> / {f.fpCount}</small>}
                        </dd>
                        {i === bestFp && <span className="best">le plus fiable</span>}
                      </div>
                      <div className={i === bestSpeed ? 'is-best' : ''}>
                        <dt>Temps par ticket</dt>
                        <dd>{formatDuration(f.g.avg_duration_s ?? null)}</dd>
                        {i === bestSpeed && <span className="best">le plus rapide</span>}
                      </div>
                      <div>
                        <dt>Tickets triés</dt>
                        <dd>
                          {f.g.analysed}
                          <small> / {total}</small>
                        </dd>
                      </div>
                    </dl>
                  </div>
                </article>
              ))}
            </div>
            <SeverityLegend present={new Set(data.groups.flatMap((g) => Object.keys(g.severities)))} />
            <DataTable
              head={['Modèle', 'Tickets en HIGH', 'Fausses alertes en HIGH', 'Temps par ticket', 'Tickets triés', ...SEVERITY_ORDER.map(severityLabel)]}
              rows={facts.map((f) => [
                `${f.g.provider}, ${modeLabel(f.g.mode).toLowerCase()}`,
                percent(f.high),
                f.fp == null ? '—' : `${f.fpHigh} sur ${f.fpCount}`,
                formatDuration(f.g.avg_duration_s ?? null),
                f.g.analysed,
                ...SEVERITY_ORDER.map((s) => f.g.severities[s] ?? 0),
              ])}
            />
          </section>

          <section className="dash-section" aria-labelledby="q-categories">
            <div className="dash-section-head">
              <h2 id="q-categories">Quels incidents sont graves ?</h2>
              <p>
                Part des tickets classés HIGH, par catégorie. Plus le trait est long, plus les modèles divergent.
              </p>
            </div>
            <div className="panel">
              <ul className="model-legend" aria-label="Modèles">
                {data.groups.map((g) => (
                  <li key={groupKey(g)}>
                    <i className={`model-dot model-${slot(g.provider)}${mixed && g.mode === 'complet' ? ' hollow' : ''}`} />
                    {name(g)}
                  </li>
                ))}
              </ul>
              <Dumbbell rows={categoryRows} bind={bind} unit="classés HIGH" />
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

          <section className="dash-section" aria-labelledby="q-agreement">
            <div className="dash-section-head">
              <h2 id="q-agreement">Où les modèles ne sont-ils pas d'accord ?</h2>
              <p>Les tickets à revoir à la main, les plus grands écarts d'abord. Un clic ouvre le ticket.</p>
            </div>
            {data.agreement.length === 0 ? (
              <p className="empty">Aucun ticket n'a encore été trié par deux modèles avec la même profondeur.</p>
            ) : (
              <div className="agreements">
                {data.agreement.map((p) => (
                  <Agreement
                    key={`${p.a}-${p.b}-${p.mode}`}
                    p={p}
                    mixed={mixed}
                    slot={slot}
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
  slot,
  open,
  onToggle,
  category,
  onOpen,
}: {
  p: Pair
  mixed: boolean
  slot: (provider: string) => number
  open: boolean
  onToggle: () => void
  category: (id: string) => string | undefined
  onOpen: (id: string) => void
}) {
  const list = p.disagreements ?? []
  const shown = open ? list : list.slice(0, DISAGREEMENTS_SHOWN)
  const agree = share(p.same, p.common)
  const sevs = SEVERITY_ORDER.filter((s) => p.matrix[s] || Object.values(p.matrix).some((row) => row[s]))
  return (
    <div className="panel agreement">
      <div className="agreement-summary">
        <Gauge value={agree} caption="d'accord" label={`${percent(agree)} d'accord entre ${p.a} et ${p.b}`} />
        <div>
          <h3>
            <span className={`model-dot model-${slot(p.a)}`} aria-hidden="true" /> {p.a}
            <span className="vs">et</span>
            <span className={`model-dot model-${slot(p.b)}`} aria-hidden="true" /> {p.b}
          </h3>
          {mixed && <p className="muted">{modeLabel(p.mode)}</p>}
          <p className="agree-caption">
            Même sévérité pour <strong>{p.same}</strong> des {p.common} tickets triés par les deux.{' '}
            <strong className="to-review">{p.common - p.same} à revoir.</strong>
          </p>
        </div>
      </div>

      {list.length > 0 && (
        <div className="disagreements-head" aria-hidden="true">
          <span>Ticket</span>
          <span className="verdicts">
            <span className="who">
              <i className={`model-dot model-${slot(p.a)}`} />
              {p.a}
            </span>
            <span className="who">
              <i className={`model-dot model-${slot(p.b)}`} />
              {p.b}
            </span>
          </span>
        </div>
      )}
      {list.length > 0 && (
        <ul className="disagreements">
          {shown.map((d) => (
            <li key={d.ticket_id}>
              <button type="button" className="disagreement" onClick={() => onOpen(d.ticket_id)}>
                <span className="ticket-id num">{d.ticket_id}</span>
                <span className="cat">{category(d.ticket_id) ?? 'Ticket'}</span>
                <span className="verdicts">
                  <span className={`badge sev-${d.a.replace(' ', '-')}`} aria-hidden="true">
                    {severityLabel(d.a)}
                  </span>
                  <span className={`badge sev-${d.b.replace(' ', '-')}`} aria-hidden="true">
                    {severityLabel(d.b)}
                  </span>
                  <span className="sr-only">
                    {p.a} {severityLabel(d.a)}, {p.b} {severityLabel(d.b)}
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
        head={[`${p.a} (lignes) / ${p.b} (colonnes)`, ...sevs.map(severityLabel)]}
        rows={sevs.map((r) => [severityLabel(r), ...sevs.map((c) => p.matrix[r]?.[c] ?? 0)])}
      />
    </div>
  )
}
