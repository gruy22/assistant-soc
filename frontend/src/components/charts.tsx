// Graphiques simples des statistiques (SVG/CSS, sans bibliothèque). Règles suivies :
// couleurs de sévérité = palette de statut (toujours avec légende, libellé et vue tableau),
// 2 px d'écart entre segments, texte jamais dans la couleur des données, infobulle au survol
// et au focus clavier.
import type { CSSProperties } from 'react'
import { severityLabel } from '../labels'
import { pct, SEVERITY_ORDER, sevClass } from '../severity'

// --- Légende -------------------------------------------------------------------

export function SeverityLegend({ present }: { present?: Set<string> }) {
  const items = SEVERITY_ORDER.filter((s) => !present || present.has(s))
  return (
    <ul className="legend" aria-label="Légende des sévérités">
      {items.map((s) => (
        <li key={s}>
          <span className={`swatch ${sevClass(s)}`} />
          {severityLabel(s)}
        </li>
      ))}
    </ul>
  )
}

/** Vue tableau (équivalent accessible de chaque graphique), repliée par défaut. */
export function DataTable({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  return (
    <details className="data-view">
      <summary>Voir les données</summary>
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              {head.map((h, i) => (
                <th key={h} scope="col" className={i ? 'num end' : ''}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={String(r[0])}>
                {r.map((c, i) => (
                  <td key={i} className={i ? 'num end' : ''}>
                    {c}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  )
}

// --- Anneau des sévérités ----------------------------------------------------------

/** Anneau SVG d'une répartition de sévérités, 2 px d'écart entre les parts.
 * Le centre affiche une valeur (ex. la part de HIGH). Libellé accessible = répartition complète. */
export function Donut({
  severities,
  label,
  value,
  caption,
  size = 148,
}: {
  severities: Record<string, number>
  label: string
  value: string
  caption: string
  size?: number
}) {
  const stroke = 12
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const total = Object.values(severities).reduce((a, b) => a + b, 0)
  const parts = SEVERITY_ORDER.filter((s) => severities[s])
  const gap = parts.length > 1 ? 3 : 0
  // Début de chaque part sur le cercle (somme des parts précédentes)
  const starts = parts.map((_, i) => parts.slice(0, i).reduce((a, s) => a + (severities[s] / total) * c, 0))
  const detail = parts.map((s) => `${severityLabel(s)} ${pct(severities[s], total)} %`).join(', ')
  return (
    <div className="donut" style={{ width: size, height: size }} role="img" aria-label={`${label} : ${detail}`}>
      <svg viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle className="donut-track" cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} />
        {parts.map((s, i) => {
          const len = (severities[s] / total) * c
          return (
            <circle
              key={s}
              className={`donut-seg stroke-${s.replace(' ', '-')}`}
              cx={size / 2}
              cy={size / 2}
              r={r}
              strokeWidth={stroke}
              strokeDasharray={`${Math.max(len - gap, 1)} ${c}`}
              strokeDashoffset={-starts[i]}
            />
          )
        })}
      </svg>
      <div className="donut-center" aria-hidden="true">
        <strong>{value}</strong>
        <span>{caption}</span>
      </div>
    </div>
  )
}

// --- Jauge circulaire ------------------------------------------------------------------

/** Jauge circulaire d'une part (0 à 1), en couleur d'accent, valeur au centre. */
export function Gauge({ value, label, caption, size = 132 }: { value: number; label: string; caption: string; size?: number }) {
  const stroke = 10
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  return (
    <div className="donut gauge" style={{ width: size, height: size }} role="img" aria-label={label}>
      <svg viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle className="donut-track" cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} />
        <circle
          className="gauge-arc"
          cx={size / 2}
          cy={size / 2}
          r={r}
          strokeWidth={stroke}
          strokeDasharray={`${value * c} ${c}`}
          style={{ '--c': `${c}px` } as CSSProperties}
        />
      </svg>
      <div className="donut-center" aria-hidden="true">
        <strong>{Math.round(value * 100)} %</strong>
        <span>{caption}</span>
      </div>
    </div>
  )
}

// --- Tableau à barres (une colonne par modèle) ------------------------------------

export interface BarColumn {
  key: string
  label: string
  note?: string // profondeur, quand les deux sont affichées
  slot: number // couleur du modèle (1 à 3)
}

export interface BarRow {
  label: string
  note: string
  cells: Record<string, { value: number; n: number } | undefined> // value : 0 à 1
}

/** Écart entre modèles sur une ligne, en points de pourcentage (null : moins de deux modèles). */
const spread = (row: BarRow, columns: BarColumn[]) => {
  const vals = columns.map((c) => row.cells[c.key]?.value).filter((v): v is number => v != null)
  return vals.length > 1 ? Math.round((Math.max(...vals) - Math.min(...vals)) * 100) : null
}

/** Tableau lisible d'abord : chaque case écrit sa valeur, une barre fine de la couleur du modèle
 * en donne l'ordre de grandeur, et la dernière colonne dit si les modèles sont d'accord. */
export function BarTable({ columns, rows }: { columns: BarColumn[]; rows: BarRow[] }) {
  return (
    <div className="table-wrap">
      <table className="bar-table">
        <caption className="sr-only">Part des tickets classés HIGH, par catégorie et par modèle</caption>
        <thead>
          <tr>
            <th scope="col">Catégorie</th>
            {columns.map((c) => (
              <th key={c.key} scope="col">
                <span className="bt-model">
                  <i className={`model-dot model-${c.slot}`} aria-hidden="true" />
                  {c.label}
                </span>
                {c.note && <small className="bt-note">{c.note}</small>}
              </th>
            ))}
            {columns.length > 1 && <th scope="col">Entre modèles</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const gap = spread(row, columns)
            return (
              <tr key={row.label}>
                <th scope="row">
                  {row.label}
                  <small>{row.note}</small>
                </th>
                {columns.map((c) => {
                  const cell = row.cells[c.key]
                  return (
                    <td key={c.key}>
                      {cell ? (
                        <div className="bt-cell">
                          <span className="bt-value">
                            {Math.round(cell.value * 100)} %<small>sur {cell.n}</small>
                          </span>
                          <span className={`bt-bar model-${c.slot}`} aria-hidden="true">
                            <i style={{ width: `${cell.value * 100}%` }} />
                          </span>
                        </div>
                      ) : (
                        <span className="bt-none">Pas encore trié</span>
                      )}
                    </td>
                  )
                })}
                {columns.length > 1 && (
                  <td>
                    {gap == null ? (
                      <span className="bt-none">—</span>
                    ) : gap >= 50 ? (
                      <span className="gap-chip strong">Fort désaccord, {gap} pts</span>
                    ) : gap >= 20 ? (
                      <span className="gap-chip">Désaccord, {gap} pts</span>
                    ) : (
                      <span className="gap-ok">D'accord</span>
                    )}
                  </td>
                )}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
