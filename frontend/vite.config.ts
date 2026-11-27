import { Agent } from 'node:http'
import react from '@vitejs/plugin-react'
import { defineConfig, type ProxyOptions } from 'vite'

// En dev, les appels d'API sont relayés vers l'API locale : le navigateur ne voit qu'un
// seul domaine, donc pas de configuration CORS. En prod, FastAPI sert le build (même domaine).
//
// Connexions maintenues (keep-alive) : par défaut le relais envoie « Connection: close », et
// uvicorn sous Windows coupe alors environ une connexion sur deux (ECONNRESET). Les connexions
// inactives sont abandonnées après 4 s, avant qu'uvicorn ne les ferme lui-même (5 s).
const api: ProxyOptions = {
  target: 'http://127.0.0.1:8000',
  agent: new Agent({ keepAlive: true, timeout: 4000 }),
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: {
      '/playground': api,
      '/triage': api,
      '/health': api,
    },
  },
})
