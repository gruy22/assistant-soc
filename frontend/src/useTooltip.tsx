import { useState, type FocusEvent, type MouseEvent } from 'react'

interface Tip {
  text: string
  x: number
  y: number
}

/** Infobulle partagée : suit la souris, ou se place sur l'élément focalisé au clavier.
 * `bind(texte)` donne les propriétés à poser sur chaque marque ; `node` est l'infobulle à afficher. */
export function useTooltip() {
  const [tip, setTip] = useState<Tip | null>(null)
  const bind = (text: string) => ({
    tabIndex: 0,
    'aria-label': text,
    onMouseMove: (e: MouseEvent) => setTip({ text, x: e.clientX, y: e.clientY }),
    onMouseLeave: () => setTip(null),
    onFocus: (e: FocusEvent<HTMLElement>) => {
      const r = e.currentTarget.getBoundingClientRect()
      setTip({ text, x: r.left + r.width / 2, y: r.top })
    },
    onBlur: () => setTip(null),
  })
  const node = tip && (
    <div className="tooltip" role="tooltip" style={{ left: tip.x, top: tip.y }}>
      {tip.text}
    </div>
  )
  return { bind, node }
}

export type Bind = ReturnType<typeof useTooltip>['bind']
