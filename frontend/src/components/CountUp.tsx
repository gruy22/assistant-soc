import { useReducedMotion } from 'motion/react'
import { useEffect, useRef } from 'react'

const DURATION_MS = 800
// Même courbe que EASE (départ vif, arrivée douce), en version fonction
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3)

/** Nombre qui défile jusqu'à sa valeur, depuis la valeur affichée précédemment.
 * Le texte est écrit directement dans le DOM (pas de rendu React à chaque image).
 * Les lecteurs d'écran lisent la valeur finale. */
export function CountUp({ value, format = (v) => String(Math.round(v)) }: { value: number; format?: (v: number) => string }) {
  const reduce = useReducedMotion()
  const ref = useRef<HTMLSpanElement>(null)
  const shown = useRef(0)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const from = shown.current
    if (reduce || from === value) {
      shown.current = value
      el.textContent = format(value)
      return
    }
    const start = performance.now()
    let frame = 0
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / DURATION_MS)
      shown.current = from + (value - from) * easeOut(t)
      el.textContent = format(shown.current)
      if (t < 1) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [value, reduce, format])

  return (
    <>
      <span ref={ref} aria-hidden="true">
        {format(0)}
      </span>
      <span className="sr-only">{format(value)}</span>
    </>
  )
}
