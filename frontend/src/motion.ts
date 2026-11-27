// Animations communes (bibliothèque Motion). Règles : courtes (≤ 0,5 s), une seule par
// interaction, et aucune si le système demande moins d'animations (MotionConfig dans main.tsx).
import type { Transition } from 'motion/react'

/** Courbe commune : départ vif, arrivée douce. */
export const EASE: Transition['ease'] = [0.2, 0.8, 0.2, 1]

/** Ressort de l'indicateur de navigation et du contrôle segmenté. */
export const SLIDE: Transition = { type: 'spring', stiffness: 520, damping: 40, mass: 0.8 }

/** Apparition d'un bloc : léger fondu montant. */
export const fadeUp = (delay = 0) => ({
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.35, ease: EASE, delay },
})

