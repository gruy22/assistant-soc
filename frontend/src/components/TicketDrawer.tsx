import { m } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { api, type Analysis } from '../api'
import { useApp } from '../appContext'
import { formatDate } from '../format'
import { humanizeError, modeLabel, severityLabel } from '../labels'
import { EASE } from '../motion'
import { FormattedText } from './FormattedText'
import { Icon } from './Icon'

// Champs déjà affichés en tête du panneau : les autres sont listés dans « Détails »
const SHOWN = new Set(['id', 'event', 'category', 'host', 'source', 'timestamp'])

const FIELD_LABEL: Record<string, string> = {
  user: 'Utilisateur',
  source_ip: 'IP source',
  destination_ip: 'IP destination',
  destination_port: 'Port destination',
  port: 'Port',
  failed_attempts: 'Échecs de connexion',
  scanned_ports: 'Ports scannés',
  process_tree: 'Arbre de processus',
  iocs: 'Indicateurs de compromission',
  attribute_changed: 'Attribut modifié',
  whitelisted_by_dsi: 'Autorisé par la DSI',
  beacon_interval_s: 'Intervalle des balises (s)',
  url_clicked: 'Lien cliqué',
  sender: 'Expéditeur',
  credentials_submitted: 'Identifiants saisis',
  domain_pattern: 'Motif de domaine',
  volume_mb: 'Volume (Mo)',
  missing_cve: 'CVE manquantes',
  product: 'Produit',
}

const show = (value: unknown): string => {
  if (typeof value === 'boolean') return value ? 'Oui' : 'Non'
  if (Array.isArray(value)) return value.join(', ')
  if (value && typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

/** Panneau latéral : contenu d'un ticket et toutes ses analyses. Échap ou clic à côté pour fermer. */
export function TicketDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const { tickets } = useApp()
  const ticket = tickets.get(id)
  const [analyses, setAnalyses] = useState<{ id: string; rows: Analysis[]; error: string | null } | null>(null)
  const closeRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    let current = true
    api.analyses({ ticket_id: id, limit: 50 }).then(
      (rows) => current && setAnalyses({ id, rows, error: null }),
      (e: Error) => current && setAnalyses({ id, rows: [], error: humanizeError(e.message) }),
    )
    return () => {
      current = false
    }
  }, [id])

  // Focus sur « Fermer » à l'ouverture, retour au déclencheur à la fermeture, Échap pour fermer
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    closeRef.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      previous?.focus()
    }
  }, [onClose])

  const loaded = analyses?.id === id ? analyses : null
  const extra = ticket ? Object.entries(ticket).filter(([k]) => !SHOWN.has(k)) : []

  return (
    <>
      <m.div
        className="drawer-backdrop"
        onClick={onClose}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.2 }}
      />
      <m.aside
        className="drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="drawer-title"
        initial={{ x: '100%' }}
        animate={{ x: 0 }}
        exit={{ x: '100%' }}
        transition={{ duration: 0.32, ease: EASE }}
      >
        <div className="drawer-head">
          <div>
            <h2 id="drawer-title">
              <span className="num">{id}</span> {ticket ? ticket.category : ''}
            </h2>
            {ticket && (
              <p>
                {ticket.host}, signalé par {ticket.source} le {formatDate(ticket.timestamp)}
              </p>
            )}
          </div>
          <button ref={closeRef} type="button" className="btn btn-quiet" onClick={onClose} aria-label="Fermer le détail">
            <Icon name="close" />
          </button>
        </div>

        <div className="drawer-body">
          {ticket ? (
            <>
              <p className="event">{ticket.event}</p>
              {extra.length > 0 && (
                <dl className="facts">
                  {extra.map(([k, v]) => (
                    <div key={k} style={{ display: 'contents' }}>
                      <dt>{FIELD_LABEL[k] ?? k}</dt>
                      <dd>{show(v)}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </>
          ) : (
            <p className="muted">Contenu du ticket indisponible.</p>
          )}

          <h3>Analyses</h3>
          {loaded?.error && <p className="notice notice-error">{loaded.error}</p>}
          {!loaded && <p className="muted">Chargement…</p>}
          {loaded && loaded.rows.length === 0 && !loaded.error && (
            <p className="muted">Ce ticket n'a pas encore été trié.</p>
          )}
          {loaded?.rows.map((a) => (
            <article key={a.id} className="analysis">
              <div className="analysis-head">
                <span className={`badge sev-${a.severity.replace(' ', '-')}`}>{severityLabel(a.severity)}</span>
                <strong>{a.provider}</strong>
                <span>{modeLabel(a.mode)}</span>
                <span>{formatDate(a.analysed_at)}</span>
                <span className="num">{a.duration_s} s</span>
              </div>
              {a.mode === 'rapide' ? (
                <p className="muted" style={{ margin: 0 }}>
                  Tri « sévérité seule » : le modèle n'a donné que la sévérité. Lancez une analyse détaillée pour obtenir
                  l'explication et les actions.
                </p>
              ) : (
                <div className="answer">
                  <FormattedText text={a.answer} />
                </div>
              )}
            </article>
          ))}
        </div>
      </m.aside>
    </>
  )
}
