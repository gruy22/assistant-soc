import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { LazyMotion, MotionConfig } from 'motion/react'
// Polices hébergées avec l'application (aucun appel à un service externe)
import '@fontsource-variable/schibsted-grotesk'
import '@fontsource-variable/ibm-plex-sans'
import './styles.css'
import App from './App.tsx'

const loadFeatures = () => import('./motionFeatures').then((mod) => mod.default)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* Mouvements coupés (fondus conservés) si le système demande moins d'animations */}
    {/* Motion allégé : ses fonctions d'animation arrivent juste après le premier affichage */}
    <LazyMotion features={loadFeatures} strict>
      <MotionConfig reducedMotion="user">
        <App />
      </MotionConfig>
    </LazyMotion>
  </StrictMode>,
)
