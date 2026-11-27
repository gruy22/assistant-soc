import { useState } from 'react'
import { api, SEVERITIES, type Job, type Mode, type SummaryGroup } from '../api'
import { formatDuration, loadPref, savePref } from '../format'

const STATUS_LABEL: Record<Job['status'], string> = {
  running: 'en cours',
  stopping: 'arrêt en cours…',
  stopped: 'arrêtée',
  done: 'terminée',
}

interface Props {
  name: string
  model: string
  job: Job | undefined
  ticketsTotal: number
  groups: SummaryGroup[] // ce qui est déjà en base pour ce fournisseur (par mode)
  onChange: () => void
}

export function JobCard({ name, model, job, ticketsTotal, groups, onChange }: Props) {
  const [mode, setMode] = useState<Mode>(() => (loadPref(`mode-${name}`, 'rapide') === 'complet' ? 'complet' : 'rapide'))
  const [limit, setLimit] = useState(10)
  const [skipAnalysed, setSkipAnalysed] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const running = job?.status === 'running' || job?.status === 'stopping'
  const pct = job?.total ? Math.round((job.done / job.total) * 100) : 0
  const inBase = groups.find((g) => g.mode === mode)
  const baseSeverities = SEVERITIES.filter((s) => inBase?.severities[s])
    .map((s) => `${s} ${inBase?.severities[s]}`)
    .join(' · ')

  const chooseMode = (value: Mode) => {
    setMode(value)
    savePref(`mode-${name}`, value)
  }

  const start = async () => {
    const n = Math.max(1, Math.min(ticketsTotal || 1, Math.floor(limit) || 1))
    setLimit(n)
    // Estimation d'après la dernière analyse de ce modèle dans le même mode
    const per = job && job.mode === mode ? job.per_ticket_s : null
    const estimate = per ? ` (environ ${formatDuration(Math.round(per * n))} d'après la dernière analyse)` : ''
    const skipText = skipAnalysed ? ', sans ceux déjà analysés' : ', y compris ceux déjà analysés'
    if (!confirm(`Analyser les ${n} premier(s) ticket(s) avec ${name} en mode ${mode}${skipText}${estimate} ?`)) return
    await act(() => api.startAnalysis(name, { limit: n, mode, skip_analysed: skipAnalysed }))
  }

  const act = async (call: () => Promise<unknown>) => {
    try {
      setError(null)
      await call()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      onChange()
    }
  }

  return (
    <article className="job">
      <div className="job-head">
        <strong>
          {name}
          <small>{model}</small>
        </strong>
        <div className="job-actions">
          <select
            value={mode}
            disabled={running}
            onChange={(e) => chooseMode(e.target.value as Mode)}
            title="Rapide : sévérité seule. Complet : sévérité, explication et actions."
          >
            <option value="rapide">Rapide (sévérité seule)</option>
            <option value="complet">Complet</option>
          </select>
          <label title="Nombre de tickets à analyser (les premiers du fichier)">
            <input
              type="number"
              min={1}
              max={ticketsTotal || undefined}
              value={limit}
              disabled={running}
              onChange={(e) => setLimit(Number(e.target.value))}
            />
            / {ticketsTotal}
          </label>
          <label title="Ne pas réanalyser les tickets déjà en base pour ce modèle et ce mode">
            <input
              type="checkbox"
              checked={skipAnalysed}
              disabled={running}
              onChange={(e) => setSkipAnalysed(e.target.checked)}
            />
            ignorer les déjà analysés
          </label>
          {running ? (
            <button
              type="button"
              className="danger"
              disabled={job?.status === 'stopping'}
              onClick={() => act(() => api.stopAnalysis(name))}
            >
              Arrêter
            </button>
          ) : (
            <button type="button" className="primary" onClick={start}>
              {job ? 'Relancer' : 'Analyser'}
            </button>
          )}
        </div>
      </div>

      <div className="base">
        En base :{' '}
        <b>
          {inBase?.analysed ?? 0} / {ticketsTotal} tickets analysés en mode {mode}
          {baseSeverities && ` (${baseSeverities})`}
        </b>
      </div>

      <div className="bar">
        <div style={{ width: `${pct}%` }} />
      </div>
      <div className="stats">
        <span>
          Statut : <b>{job ? STATUS_LABEL[job.status] : 'pas lancée'}</b>
        </span>
        <span>
          Mode : <b>{job?.mode ?? '—'}</b>
        </span>
        <span>
          Analysés :{' '}
          <b>
            {job?.done ?? 0} / {job?.total ?? '—'} ({pct} %)
          </b>
        </span>
        <span>
          Ignorés : <b>{job?.skipped ?? '—'}</b>
        </span>
        <span>
          Écoulé : <b>{formatDuration(job?.elapsed_s)}</b>
        </span>
        <span>
          Restant : <b>{job?.status === 'running' ? formatDuration(job.eta_s) : '—'}</b>
        </span>
        <span>
          Par ticket : <b>{job?.per_ticket_s != null ? `${job.per_ticket_s} s` : '—'}</b>
        </span>
      </div>

      <div className="sev">
        {SEVERITIES.map((s) => (
          <div key={s} className={`sev-${s.replace(' ', '-')}`}>
            {s}
            <b>{job?.counts[s] ?? 0}</b>
          </div>
        ))}
      </div>

      {(error || (job?.errors.length ?? 0) > 0) && (
        <div className="err">{[error, ...(job?.errors ?? [])].filter(Boolean).join('\n')}</div>
      )}
    </article>
  )
}
