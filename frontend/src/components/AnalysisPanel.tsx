import { useCallback, useEffect, useState } from 'react'
import { api, type AnalysisState, type Providers, type Summary } from '../api'
import { JobCard } from './JobCard'

const POLL_MS = 2000

interface Data {
  state: AnalysisState
  summary: Summary
}

const fetchData = async (): Promise<Data> => {
  const [state, summary] = await Promise.all([api.analysisState(), api.summary()])
  return { state, summary }
}

/** Analyse en lot de data/tickets.json : une carte par fournisseur. */
export function AnalysisPanel({ providers, active }: { providers: Providers; active: boolean }) {
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState<string | null>(null)

  const apply = useCallback((promise: Promise<Data>) => {
    promise.then(
      (d) => {
        setData(d)
        setError(null)
      },
      (e: Error) => setError(e.message),
    )
  }, [])

  const refresh = useCallback(() => apply(fetchData()), [apply])

  const running = Object.values(data?.state.jobs ?? {}).some((j) => j.status === 'running' || j.status === 'stopping')

  // Rafraîchi à l'affichage de l'écran, puis toutes les 2 s tant qu'une analyse tourne
  useEffect(() => {
    if (active) apply(fetchData())
  }, [active, apply])

  useEffect(() => {
    if (!running) return
    const timer = setInterval(refresh, POLL_MS)
    return () => clearInterval(timer)
  }, [running, refresh])

  const total = data?.state.tickets_total ?? 0

  return (
    <section className="page">
      <h2>Analyse des tickets</h2>
      <p className="lead">
        Les premiers tickets de <code>data/tickets.json</code> sont envoyés au modèle choisi. Chaque analyse réussie est
        enregistrée en base ; les tickets déjà analysés avec le même modèle et le même mode sont ignorés si la case est
        cochée.
      </p>
      {error && <p className="banner-error">{error}</p>}
      <div className="jobs">
        {Object.entries(providers).map(([name, model]) => (
          <JobCard
            key={name}
            name={name}
            model={model}
            job={data?.state.jobs[name]}
            ticketsTotal={total}
            groups={data?.summary.groups.filter((g) => g.provider === name) ?? []}
            onChange={refresh}
          />
        ))}
      </div>
    </section>
  )
}
