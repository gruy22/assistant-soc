// Ordre d'empilement et de légende des sévérités : du plus grave au moins décidé
export const SEVERITY_ORDER = ['HIGH', 'MEDIUM', 'LOW', 'INCERTITUDE', 'NON RECONNUE'] as const

/** Classe CSS de remplissage d'une sévérité (palette de statut, voir styles.css). */
export const sevClass = (severity: string) => `fill-${severity.replace(' ', '-')}`

/** Pourcentage arrondi, 0 si le total est nul. */
export const pct = (part: number, total: number) => (total ? Math.round((part / total) * 100) : 0)
