import { createContext, useContext } from 'react'
import type { Providers, ProviderStatus, Ticket } from './api'

/** Données partagées par tous les écrans, chargées une fois par l'application. */
export interface AppData {
  providers: Providers
  status: Record<string, ProviderStatus>
  tickets: Map<string, Ticket>
  /** Ouvre le panneau de détail d'un ticket. */
  openTicket: (id: string) => void
}

export const AppContext = createContext<AppData>({
  providers: {},
  status: {},
  tickets: new Map(),
  openTicket: () => {},
})

export const useApp = () => useContext(AppContext)
