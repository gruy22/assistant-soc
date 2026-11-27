import { m } from 'motion/react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { api, type Analysis, type AnalysisState, type Mode } from '../api'
import { useApp } from '../appContext'
import { formatDuration, loadPref, savePref } from '../format'
import { humanizeError, KIND_LABEL, MODE_LABEL, severityLabel, timeAgo } from '../labels'
import { SEVERITY_ORDER } from '../severity'
import { fadeUp } from '../motion'
import { CountUp } from './CountUp'
import { Icon } from './Icon'

const POLL_MS = 2000
const PRIORITY_SHOWN = 12

interface Data {
  batch: AnalysisState
  analysed: number
  high: Analysis[] // dernière analyse HIGH de chaque ticket, la plus récente d'abord
}

const fetchData = async (): Promise<Data> => {
  const [batch, stats, highRows] = await Promise.all([
    api.batchState(),
    api.stats(''),
    api.analyses({ severity: 'HIGH', limit: 1000 }),
  ])
  const seen = new Set<string>()
  const high = highRows.filter((r) => !seen.has(r.ticket_id) && seen.add(r.ticket_id))
  return { batch, analysed: stats.overview.tickets_analysed, high }
}

/** Écran d'accueil : ce qui demande une action, et le lancement d'un tri. */
export function Triage({ active }: { active: boolean }) {
  const { providers, status, tickets, openTicket } = useApp()
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [fresh, setFresh] = useState<Set<string>>(new Set())
  const known = useRef<Set<string> | null>(null)

  const [provider, setProvider] = useState(() => loadPref('tri-provider', 'gemini'))
  const [mode, setMode] = useState<Mode>(() => (loadPref('tri-mode', 'rapide') === 'complet' ? 'complet' : 'rapide'))
  const [limit, setLimit] = useState(50)
  const [skip, setSkip] = useState(true)

  const apply = useCallback((promise: Promise<Data>) => {
    promise.then(
      (d) => {
        // Tickets graves apparus depuis le dernier chargement : ils s'allument une fois
        if (known.current) {
          const added = d.high.filter((r) => !known.current!.has(r.ticket_id)).map((r) => r.ticket_id)
          if (added.length) setFresh(new Set(added))
        }
        known.current = new Set(d.high.map((r) => r.ticket_id))
        setData(d)
        setError(null)
      },
      (e: Error) => setError(humanizeError(e.message)),
    )
  }, [])

  const refresh = useCallback(() => apply(fetchData()), [apply])

  const jobs = data?.batch.jobs ?? {}
  const running = Object.values(jobs).some((j) => j.status === 'running' || j.status === 'stopping')

  useEffect(() => {
    if (active) apply(fetchData())
  }, [active, apply])

  useEffect(() => {
    if (!running) return
    const timer = setInterval(refresh, POLL_MS)
    return () => clearInterval(timer)
  }, [running, refresh])

  const names = Object.keys(providers)
  const current = names.includes(provider) ? provider : (names[0] ?? provider)
  const job = jobs[current]
  const jobRunning = job?.status === 'running' || job?.status === 'stopping'
  const otherRunning = Object.values(jobs).filter((j) => j.provider !== current && j.status === 'running')
  const total = data?.batch.tickets_total ?? 500
  const graves = data?.high.length ?? 0
  const analysed = data?.analysed ?? 0
  const pct = job?.total ? Math.round((job.done / job.total) * 100) : 0
  const lastPer = job && job.mode === mode ? job.per_ticket_s : null

  const start = async () => {
    const n = Math.max(1, Math.min(total, Math.floor(limit) || 1))
    setLimit(n)
    try {
      setError(null)
      await api.startBatch(current, { limit: n, mode, skip_analysed: skip })
    } catch (e) {
      setError(humanizeError((e as Error).message))
    }
    refresh()
  }

  const stop = async () => {
    try {
      await api.stopBatch(current)
    } catch (e) {
      setError(humanizeError((e as Error).message))
    }
    refresh()
  }

  const choose = (value: string) => {
    setProvider(value)
    savePref('tri-provider', value)
  }

  const chooseMode = (value: Mode) => {
    setMode(value)
    savePref('tri-mode', value)
  }

  return (
    <div className="page">
      <header className="hero">
        <h1>
          {data == null ? (
            'Chargement du tri…'
          ) : graves > 0 ? (
            <>
              <span className="hero-count">
                <CountUp value={graves} />
              </span> ticket{graves > 1 ? 's' : ''} grave{graves > 1 ? 's' : ''} à
              traiter
            </>
          ) : analysed > 0 ? (
            <span className="hero-count calm">Aucun ticket grave pour l'instant</span>
          ) : (
            <span className="hero-count calm">Aucun ticket trié pour l'instant</span>
          )}
        </h1>
        <p>
          {analysed > 0
            ? `${analysed} tickets triés sur ${total}. Un ticket est grave quand un modèle l'a classé HIGH.`
            : `Lancez un premier tri : chaque ticket reçoit une sévérité, enregistrée pour ne pas être refait.`}
        </p>
        <div className="hero-progress">
          <div className="meter" role="img" aria-label={`${analysed} tickets triés sur ${total}`}>
            <div style={{ width: `${total ? (analysed / total) * 100 : 0}%` }} />
          </div>
          <span className="num">
            {analysed} / {total} triés
          </span>
        </div>
      </header>

      {error && (
        <p className="notice notice-error" role="alert" style={{ marginBottom: 16 }}>
          {error}
        </p>
      )}

      <section className="launch" aria-labelledby="launch-title">
        <h2 id="launch-title" className="sr-only">
          Lancer un tri
        </h2>
        <div className="launch-form">
          <label className="field">
            Modèle
            <select className="select" value={current} disabled={jobRunning} onChange={(e) => choose(e.target.value)}>
              {names.map((name) => {
                const st = status[name]
                return (
                  <option key={name} value={name}>
                    {name} ({st ? KIND_LABEL[st.kind] : providers[name]}){st && !st.available ? ', indisponible' : ''}
                  </option>
                )
              })}
            </select>
          </label>
          <label className="field">
            Profondeur
            <select className="select" value={mode} disabled={jobRunning} onChange={(e) => chooseMode(e.target.value as Mode)}>
              <option value="rapide">{MODE_LABEL.rapide}</option>
              <option value="complet">{MODE_LABEL.complet}</option>
            </select>
          </label>
          <label className="field">
            Premiers tickets du fichier
            <input
              className="input num"
              type="number"
              min={1}
              max={total}
              value={limit}
              disabled={jobRunning}
              onChange={(e) => setLimit(Number(e.target.value))}
            />
          </label>
          {jobRunning ? (
            <button type="button" className="btn btn-danger" disabled={job?.status === 'stopping'} onClick={stop}>
              <Icon name="stop" size={18} />
              {job?.status === 'stopping' ? 'Arrêt en cours…' : 'Arrêter'}
            </button>
          ) : (
            <button type="button" className="btn btn-primary" onClick={start}>
              <Icon name="play" size={18} />
              Lancer le tri
            </button>
          )}
        </div>
        <div className="launch-options">
          <label className="check">
            <input type="checkbox" checked={skip} disabled={jobRunning} onChange={(e) => setSkip(e.target.checked)} />
            Passer les tickets déjà triés
          </label>
          <span>
            {mode === 'rapide'
              ? 'Sévérité seule : rapide, sans explication ni actions.'
              : 'Analyse détaillée : sévérité, explication et trois actions au plus.'}
            {lastPer ? ` Environ ${formatDuration(Math.round(lastPer * limit))} pour ${limit} tickets.` : ''}
          </span>
        </div>

        {job && (
          <div className="run" aria-live="polite">
            <div className="run-head">
              <strong>
                {job.status === 'running'
                  ? `Tri en cours avec ${job.provider}`
                  : job.status === 'stopping'
                    ? 'Arrêt du tri…'
                    : job.status === 'stopped'
                      ? 'Tri arrêté'
                      : 'Tri terminé'}
              </strong>
              <span className="muted num">
                {job.done} sur {job.total} triés
                {job.status === 'running' && job.eta_s != null ? `, reste environ ${formatDuration(job.eta_s)}` : ''}
              </span>
            </div>
            <div className="meter" role="img" aria-label={`${pct} % du tri effectué`}>
              <div style={{ width: `${pct}%` }} />
            </div>
            <div className="run-figures">
              {SEVERITY_ORDER.filter((s) => job.counts[s]).map((s) => (
                <span key={s}>
                  {severityLabel(s)} <b className="num">{job.counts[s]}</b>
                </span>
              ))}
              {job.skipped > 0 && (
                <span>
                  Déjà triés, passés <b className="num">{job.skipped}</b>
                </span>
              )}
              {job.counts.ERREUR ? (
                <span>
                  Échecs, à refaire au prochain tri <b className="num">{job.counts.ERREUR}</b>
                </span>
              ) : null}
            </div>
            {job.errors.length > 0 && <p className="notice notice-error" style={{ marginTop: 12 }}>{humanizeError(job.errors[0])}</p>}
          </div>
        )}
        {otherRunning.length > 0 && (
          <p className="muted" style={{ margin: '12px 0 0', fontSize: 'var(--fs-xs)' }}>
            Tri aussi en cours avec {otherRunning.map((j) => j.provider).join(' et ')}.
          </p>
        )}
      </section>

      <div className="section-title">
        <h2>À traiter en priorité</h2>
        {graves > PRIORITY_SHOWN && <span className="muted">{PRIORITY_SHOWN} plus récents sur {graves}</span>}
      </div>
      {data && graves === 0 ? (
        <p className="empty">Aucun ticket grave. Lancez un tri pour classer les tickets.</p>
      ) : (
        <ul className="priority">
          {(data?.high ?? []).slice(0, PRIORITY_SHOWN).map((r, i) => {
            const t = tickets.get(r.ticket_id)
            return (
              // Les lignes arrivent en cascade, puis glissent à leur place quand la liste change
              <m.li key={r.ticket_id} layout {...fadeUp(Math.min(i, 10) * 0.03)}>
                <button
                  type="button"
                  className={`priority-row${fresh.has(r.ticket_id) ? ' is-new' : ''}`}
                  onClick={() => openTicket(r.ticket_id)}
                >
                  <span className="badge sev-HIGH">HIGH</span>
                  <span className="ticket-id num">{r.ticket_id}</span>
                  <span className="cat">{t?.category ?? 'Ticket'}</span>
                  <span className="host">
                    {t?.host ? `${t.host} (${r.provider})` : r.provider}
                  </span>
                  <span className="when">{timeAgo(r.analysed_at)}</span>
                </button>
              </m.li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
