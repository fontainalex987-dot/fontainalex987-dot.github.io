import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
// Polices intégrées à l'appli (fonctionnent hors connexion), alphabet latin uniquement.
import '@fontsource/cinzel/latin-600.css';
import '@fontsource/cinzel/latin-700.css';
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';
import { watchHostBadge } from './pwa/hostBadge';
import { registerServiceWorker } from './pwa/register';
import { App } from './ui/App';
import './ui/styles.css';
import './ui/v3.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

registerServiceWorker();
watchHostBadge();
