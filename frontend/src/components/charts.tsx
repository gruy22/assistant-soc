// Graphiques simples des statistiques (SVG/CSS, sans bibliothèque). Règles suivies :
// couleurs de sévérité = palette de statut (toujours avec légende, libellé et vue tableau),
// 2 px d'écart entre segments, texte jamais dans la couleur des données, infobulle au survol
// et au focus clavier.
import type { CSSProperties } from 'react'
import { severityLabel } from '../labels'
import { pct, SEVERITY_ORDER, sevClass } from '../severity'
import type { Bind } from '../useTooltip'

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

// --- Haltères (comparaison de modèles sur une échelle 0-100 %) ----------------------

export interface DumbbellPoint {
  key: string
  name: string // nom affiché (infobulle, valeurs)
  slot: number // couleur du modèle (1 à 3)
  hollow?: boolean // seconde profondeur d'un même modèle : point creux
  value: number // 0 à 1
  n: number
}

export interface DumbbellRow {
  label: string
  note: string
  points: DumbbellPoint[]
}

/** Une ligne par catégorie : un point par modèle sur l'échelle 0-100 %, reliés par un trait
 * (la longueur du trait = l'écart entre modèles). Valeurs écrites à droite. */
export function Dumbbell({ rows, bind, unit }: { rows: DumbbellRow[]; bind: Bind; unit: string }) {
  return (
    <div className="dumbbell">
      <div className="db-row db-axis" aria-hidden="true">
        <span />
        <div className="db-scale">
          {[0, 25, 50, 75, 100].map((t) => (
            <span key={t} style={{ left: `${t}%` }}>
              {t} %
            </span>
          ))}
        </div>
        <span />
      </div>
      {rows.map((row, i) => {
        const vals = row.points.map((p) => p.value)
        const min = Math.min(...vals)
        const max = Math.max(...vals)
        return (
          <div key={row.label} className="db-row" style={{ '--i': i } as CSSProperties}>
            <div className="db-label">
              {row.label}
              <small>{row.note}</small>
            </div>
            <div className="db-track">
              {row.points.length === 0 ? (
                <span className="db-empty">Pas encore trié</span>
              ) : (
                <>
                  {row.points.length > 1 && (
                    <span className="db-span" style={{ left: `${min * 100}%`, width: `${(max - min) * 100}%` }} />
                  )}
                  {row.points.map((p, k) => (
                    <span
                      key={p.key}
                      className={`db-dot model-${p.slot}${p.hollow ? ' hollow' : ''}`}
                      // Léger décalage vertical par modèle : deux valeurs égales restent visibles
                      style={{ left: `${p.value * 100}%`, '--dy': `${(k - (row.points.length - 1) / 2) * 7}px` } as CSSProperties}
                      {...bind(`${row.label}, ${p.name} : ${Math.round(p.value * 100)} % ${unit} (sur ${p.n})`)}
                    />
                  ))}
                </>
              )}
            </div>
            <div className="db-values">
              {row.points.map((p) => (
                <span key={p.key}>
                  <i className={`model-dot model-${p.slot}${p.hollow ? ' hollow' : ''}`} aria-hidden="true" />
                  {Math.round(p.value * 100)} %
                </span>
              ))}
            </div>
          </div>
        )
      })}
    </div>
  )
}
