import { m } from 'motion/react'
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { api, type ChatMessage } from '../api'
import { useApp } from '../appContext'
import { loadPref, savePref } from '../format'
import { humanizeError, KIND_LABEL, severityIn } from '../labels'
import { fadeUp } from '../motion'
import { FormattedText } from './FormattedText'
import { Icon } from './Icon'

// Mémoire envoyée au modèle : les 6 derniers messages (3 échanges), comme le serveur
const HISTORY_SENT = 6

// Exemples proposés quand la conversation est vide : un clic les envoie tels quels
const EXAMPLES = [
  {
    title: 'Connexion root après une force brute SSH',
    text: 'Alerte : 25 échecs de connexion SSH en 2 minutes sur srv-web-01 depuis 185.220.101.4, puis une connexion réussie avec le compte root.',
  },
  {
    title: 'Requêtes DNS suspectes depuis la comptabilité',
    text: 'Alerte : 40 requêtes DNS TXT longues vers xk3-update.top depuis PC-COMPTA-07 en 5 minutes.',
  },
  {
    title: 'Mimikatz détecté sur un poste RH',
    text: 'Alerte : processus mimikatz.exe détecté par l’EDR sur PC-RH-04, lancé depuis le dossier Téléchargements.',
  },
]

interface Bubble {
  id: number
  role: 'user' | 'bot'
  text: string
  provider?: string
  model?: string
  duration?: number
  error?: boolean
  pending?: boolean
}

export function Chat() {
  const { providers, status } = useApp()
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

  // Défile vers le dernier message (pas à l'ouverture : l'introduction reste visible en entier)
  useEffect(() => {
    if (bubbles.length) endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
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
  }

  const send = async (text: string) => {
    const prompt = text.trim()
    if (!prompt || busy) return
    const used = current
    const userId = nextId.current++
    const botId = nextId.current++
    setInput('')
    setStartedAt(Date.now())
    setNow(Date.now())
    setBubbles((b) => [...b, { id: userId, role: 'user', text: prompt }, { id: botId, role: 'bot', text: '', provider: used, pending: true }])
    const update = (patch: Partial<Bubble>) => setBubbles((b) => b.map((x) => (x.id === botId ? { ...x, ...patch } : x)))
    try {
      const res = await api.chat(used, prompt, history.current.slice(-HISTORY_SENT))
      history.current.push({ role: 'user', content: prompt }, { role: 'assistant', content: res.answer })
      update({ pending: false, text: res.answer, model: res.model, duration: res.duration_s })
    } catch (err) {
      update({ pending: false, error: true, text: humanizeError((err as Error).message) })
    } finally {
      setStartedAt(null)
      inputRef.current?.focus()
    }
  }

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    void send(input)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      void send(input)
    }
  }

  const clear = () => {
    history.current = []
    setBubbles([])
    inputRef.current?.focus()
  }

  return (
    <div className="assistant">
      <div className="thread-scroll">
        <div className="thread" aria-live="polite">
          {bubbles.length === 0 && (
            <div className="thread-intro">
              <h1>Assistant</h1>
              <p>
                Décrivez ou collez une alerte : l'assistant donne sa sévérité, l'explique en deux phrases et propose
                trois actions au plus. Il se souvient des trois derniers échanges.
              </p>
              <div className="examples">
                {EXAMPLES.map((ex, i) => (
                  <m.button
                    key={ex.title}
                    type="button"
                    className="example"
                    onClick={() => void send(ex.text)}
                    {...fadeUp(0.08 + i * 0.06)}
                  >
                    <strong>{ex.title}</strong>
                    <span>{ex.text}</span>
                  </m.button>
                ))}
              </div>
            </div>
          )}

          {bubbles.map((b) =>
            b.role === 'user' ? (
              <m.div key={b.id} className="msg-user" {...fadeUp()}>
                {b.text}
              </m.div>
            ) : (
              <m.div
                key={b.id}
                {...fadeUp(0.05)}
                className={`msg-bot${b.error ? ' error' : ''}${!b.pending && !b.error && severityIn(b.text) ? ` has-sev-${severityIn(b.text)}` : ''}`}
              >
                {b.pending ? (
                  <span className="thinking">
                    {b.provider} analyse l'alerte, {elapsed} s
                  </span>
                ) : (
                  <div className="answer">
                    <FormattedText text={b.text} />
                  </div>
                )}
                {!b.pending && !b.error && (
                  <div className="msg-meta">
                    <span>{b.provider}</span>
                    <span>{b.model}</span>
                    <span className="num">{b.duration} s</span>
                  </div>
                )}
              </m.div>
            ),
          )}
          <div ref={endRef} />
        </div>
      </div>

      <form className="composer" onSubmit={onSubmit}>
        <div className="composer-box">
          <label htmlFor="chat-input" className="sr-only">
            Alerte à analyser
          </label>
          <textarea
            id="chat-input"
            ref={inputRef}
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Décrivez une alerte de sécurité…"
          />
          <div className="composer-actions">
            <div className="left">
              <label htmlFor="chat-model" className="sr-only">
                Modèle
              </label>
              <select id="chat-model" className="select" value={current} onChange={(e) => choose(e.target.value)}>
                {names.map((name) => {
                  const st = status[name]
                  return (
                    <option key={name} value={name}>
                      {name} ({st ? KIND_LABEL[st.kind] : providers[name]}){st && !st.available ? ', indisponible' : ''}
                    </option>
                  )
                })}
              </select>
              {bubbles.length > 0 && (
                <button type="button" className="btn btn-quiet" onClick={clear}>
                  Nouvelle conversation
                </button>
              )}
            </div>
            <button type="submit" className="btn btn-primary" disabled={busy || !input.trim()}>
              <Icon name="send" size={18} />
              Envoyer
            </button>
          </div>
        </div>
        <p className="composer-hint">Entrée pour envoyer, Maj + Entrée pour aller à la ligne.</p>
      </form>
    </div>
  )
}
