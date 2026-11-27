import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// Polices hébergées avec l'application (aucun appel à un service externe)
import '@fontsource-variable/schibsted-grotesk'
import '@fontsource-variable/ibm-plex-sans'
import './styles.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
