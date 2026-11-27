import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { api, type ChatMessage, type Providers } from '../api'
import { loadPref, savePref } from '../format'
import { FormattedText } from './FormattedText'

// Mémoire envoyée au modèle : les 6 derniers messages (3 échanges), comme le serveur
const HISTORY_SENT = 6

interface Bubble {
  id: number
  role: 'user' | 'bot'
  text: string
  meta?: string
  error?: boolean
  pending?: boolean
}

export function Chat({ providers }: { providers: Providers }) {
  const [provider, setProvider] = useState(() => loadPref('provider', 'gemini'))
  const [bubbles, setBubbles] = useState<Bubble[]>([])
  const [input, setInput] = useState('')
  // Début de l'appel en cours (null : aucun) et horloge du compteur « réfléchit… N s »
  const [startedAt, setStartedAt] = useState<number | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const busy = startedAt !== null
  const elapsed = startedAt ? Math.max(0, Math.round((now - startedAt) / 1000)) : 0
  // Échanges réussis uniquement, partagés entre fournisseurs
  const history = useRef<ChatMessage[]>([])
  const nextId = useRef(0)
  const endRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)

  // Fournisseur mémorisé disparu de l'API : on prend le premier disponible
  const names = Object.keys(providers)
  const current = names.includes(provider) ? provider : (names[0] ?? provider)

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [bubbles])

  // Zone de saisie à la hauteur de son contenu (plafonnée en CSS)
  useLayoutEffect(() => {
    const el = inputRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [input])

  useEffect(() => {
    if (!busy) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [busy])

  const choose = (name: string) => {
    setProvider(name)
    savePref('provider', name)
    inputRef.current?.focus()
  }

  const send = async (e?: FormEvent) => {
    e?.preventDefault()
    const prompt = input.trim()
    if (!prompt || busy) return
    const used = current
    const userId = nextId.current++
    const botId = nextId.current++
    setInput('')
    setStartedAt(Date.now())
    setNow(Date.now())
    setBubbles((b) => [...b, { id: userId, role: 'user', text: prompt }, { id: botId, role: 'bot', text: used, pending: true }])
    const update = (patch: Partial<Bubble>) => setBubbles((b) => b.map((x) => (x.id === botId ? { ...x, ...patch } : x)))
    try {
      const res = await api.chat(used, prompt, history.current.slice(-HISTORY_SENT))
      history.current.push({ role: 'user', content: prompt }, { role: 'assistant', content: res.answer })
      update({ pending: false, text: res.answer, meta: `${res.provider} · ${res.model} · ${res.duration_s} s` })
    } catch (err) {
      update({ pending: false, error: true, text: (err as Error).message, meta: used })
    } finally {
      setStartedAt(null)
      inputRef.current?.focus()
    }
  }

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      void send()
    }
  }

  const clear = () => {
    history.current = []
    setBubbles([])
    inputRef.current?.focus()
  }

  return (
    <div className="chat">
      <div className="chat-toolbar">
        <div className="switch" role="group" aria-label="Modèle">
          {Object.entries(providers).map(([name, model]) => (
            <button key={name} type="button" className={name === current ? 'active' : ''} onClick={() => choose(name)}>
              {name}
              <small>{model}</small>
            </button>
          ))}
        </div>
        <button type="button" className="ghost" onClick={clear} title="Effacer la conversation et la mémoire">
          Effacer
        </button>
      </div>

      <div className="thread-scroll">
        <div className="thread">
          {bubbles.length === 0 && <p className="empty">Colle une alerte de sécurité pour l'analyser.</p>}
          {bubbles.map((b) => (
            <div key={b.id} className={`msg ${b.role}${b.error ? ' error' : ''}`}>
              {b.pending ? (
                <span className="pending">
                  {b.text} réfléchit… {elapsed} s
                </span>
              ) : (
                <FormattedText text={b.text} />
              )}
              {b.meta && <div className="meta">{b.meta}</div>}
            </div>
          ))}
          <div ref={endRef} />
        </div>
      </div>

      <footer className="composer">
        <form onSubmit={send}>
          <textarea
            ref={inputRef}
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Décris une alerte…"
            autoFocus
          />
          <button type="submit" className="primary" disabled={busy || !input.trim()}>
            Envoyer
          </button>
        </form>
        <p className="hint">
          Entrée pour envoyer · Maj+Entrée pour aller à la ligne · le modèle se souvient des 3 derniers échanges ·
          « Effacer » remet la mémoire à zéro
        </p>
      </footer>
    </div>
  )
}
