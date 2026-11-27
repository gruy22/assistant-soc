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

// --- Barre segmentée (une répartition de sévérités) ------------------------------

/** Barre segmentée : « tall » (28 px, part affichée dans le bloc si elle tient) ou fine (8 px). */
export function SeverityBar({
  severities,
  label,
  bind,
  tall = false,
}: {
  severities: Record<string, number>
  label: string
  bind: Bind
  tall?: boolean
}) {
  const total = Object.values(severities).reduce((a, b) => a + b, 0)
  const parts = SEVERITY_ORDER.filter((s) => severities[s]).map((s) => ({ s, n: severities[s] }))
  return (
    <div className={`segbar ${tall ? 'tall' : 'thin'}`} role="img" aria-label={label}>
      {parts.map(({ s, n }) => {
        const share = pct(n, total)
        return (
          <div
            key={s}
            className={`seg ${sevClass(s)}`}
            style={{ flexGrow: n } as CSSProperties}
            {...bind(`${label}, ${severityLabel(s)} : ${n} (${share} %)`)}
          >
            {/* Part affichée seulement si le bloc est assez large pour l'écrire sans la couper */}
            {tall && share >= 9 && <span>{share} %</span>}
          </div>
        )
      })}
    </div>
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
