// Libellés de l'interface (ux-copy) : les valeurs de l'API restent techniques, l'interface parle
// le langage de l'analyste.
import type { Mode } from './api'

export const MODE_LABEL: Record<Mode, string> = {
  rapide: 'Sévérité seule',
  complet: 'Analyse détaillée',
}

export const modeLabel = (mode: string) => MODE_LABEL[mode as Mode] ?? mode

/** HIGH, MEDIUM et LOW restent tels quels (format de sortie imposé au modèle) ; les autres sont expliqués. */
export const SEVERITY_LABEL: Record<string, string> = {
  INCERTITUDE: 'Incertitude',
  'NON RECONNUE': 'Réponse illisible',
  ERREUR: 'Erreur',
}

export const severityLabel = (severity: string) => SEVERITY_LABEL[severity] ?? severity

export const KIND_LABEL: Record<string, string> = { cloud: 'cloud', local: 'local' }

/** Message d'erreur compréhensible : ce qui s'est passé, et que faire. */
export function humanizeError(message: string): string {
  if (/quota|429|RESOURCE_EXHAUSTED/i.test(message))
    return 'Gemini a atteint son quota. Réessayez dans une minute ou choisissez un modèle local.'
  if (/ollama/i.test(message) && /(connect|répond|refused|wsarecv|500)/i.test(message))
    return "Le modèle local ne répond pas. Vérifiez qu'Ollama est lancé sur le PC, puis réessayez."
  if (/Failed to fetch|NetworkError|Load failed/i.test(message))
    return "L'API ne répond pas. Vérifiez qu'elle est lancée, puis réessayez."
  return message
}

/** Date relative courte : « à l'instant », « il y a 5 min », « il y a 3 h », sinon la date. */
export function timeAgo(iso: string, now = Date.now()): string {
  const seconds = Math.round((now - new Date(iso).getTime()) / 1000)
  if (seconds < 60) return "à l'instant"
  if (seconds < 3600) return `il y a ${Math.floor(seconds / 60)} min`
  if (seconds < 86400) return `il y a ${Math.floor(seconds / 3600)} h`
  return new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })
}

/** Sévérité lue dans une réponse du modèle (ligne « Sévérité : X »), pour le liseré du chat. */
export function severityIn(answer: string): string | null {
  const match = answer.match(/s[ée]v[ée]rit[ée]\W*(HIGH|MEDIUM|LOW)/i)
  return match ? match[1].toUpperCase() : null
}
