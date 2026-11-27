// Client typé de l'API FastAPI (mêmes chemins en dev, via le relais de Vite, et en prod).

export type Providers = Record<string, string> // nom -> modèle
export type Mode = 'rapide' | 'complet'
export type JobStatus = 'running' | 'stopping' | 'stopped' | 'done'

export interface ChatMessage {
  role: 'user' | 'assistant'
  content: string
}

export interface AskResponse {
  provider: string
  model: string
  answer: string
  duration_s: number
}

export interface Job {
  provider: string
  model: string
  mode: Mode
  status: JobStatus
  total: number
  skipped: number
  done: number
  counts: Record<string, number>
  errors: string[]
  elapsed_s: number
  eta_s: number | null
  per_ticket_s: number | null
}

export interface AnalysisState {
  tickets_total: number
  jobs: Record<string, Job>
}

export interface SummaryGroup {
  provider: string
  mode: Mode
  analysed: number
  severities: Record<string, number>
}

export interface Summary {
  tickets_total: number
  groups: SummaryGroup[]
}

export interface Analysis {
  id: number
  ticket_id: string
  provider: string
  model: string
  mode: Mode
  severity: string
  answer: string
  duration_s: number
  analysed_at: string
}

export interface StatsGroup {
  provider: string
  mode: Mode
  model: string
  analysed: number
  severities: Record<string, number>
  avg_duration_s?: number
}

export interface Stats {
  tickets_total: number
  mode: Mode | null
  overview: {
    tickets_analysed: number
    analyses_total: number
    latest_total: number
    high_share: number | null
    avg_duration_s: number | null
  }
  groups: StatsGroup[]
  by_category: { category: string; tickets: number; groups: StatsGroup[] }[]
  whitelisted: { tickets: number; groups: StatsGroup[] }
  agreement: {
    mode: Mode
    a: string
    b: string
    common: number
    same: number
    matrix: Record<string, Record<string, number>>
  }[]
}

export const SEVERITIES =['HIGH', 'MEDIUM', 'LOW', 'INCERTITUDE', 'NON RECONNUE', 'ERREUR'] as const

// FastAPI renvoie `detail` en texte (erreurs métier) ou en liste (erreurs de validation 422)
function errorMessage(data: unknown, fallback: string): string {
  const detail = (data as { detail?: unknown } | null)?.detail
  if (typeof detail === 'string') return detail
  if (Array.isArray(detail)) return detail.map((d) => d.msg ?? JSON.stringify(d)).join(' ; ')
  return fallback
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, init)
  const data = await res.json().catch(() => null)
  if (!res.ok) throw new Error(errorMessage(data, `${res.status} ${res.statusText}`))
  return data as T
}

const postJson = (body: unknown): RequestInit => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})

export const api = {
  providers: () => request<Providers>('/playground/providers'),

  ask: (provider: string, prompt: string, history: ChatMessage[]) =>
    request<AskResponse>('/playground/ask', postJson({ provider, prompt, history })),

  analysisState: () => request<AnalysisState>('/playground/analysis'),

  startAnalysis: (provider: string, options: { limit: number; mode: Mode; skip_analysed: boolean }) =>
    request<Job>(`/playground/analysis/${encodeURIComponent(provider)}/start`, postJson(options)),

  stopAnalysis: (provider: string) =>
    request<Job>(`/playground/analysis/${encodeURIComponent(provider)}/stop`, { method: 'POST' }),

  summary: () => request<Summary>('/triage/summary'),

  stats: (mode: Mode | '') => request<Stats>(`/triage/stats${mode ? `?mode=${mode}` : ''}`),

  analyses: (filters: { ticket_id?: string; provider?: string; mode?: string; limit?: number }) => {
    const params = new URLSearchParams()
    for (const [key, value] of Object.entries(filters)) if (value) params.set(key, String(value))
    return request<Analysis[]>(`/triage/analyses?${params}`)
  },
}
