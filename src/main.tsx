import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { unlockAudio } from './callout/chime';
import { startAutoPick } from './store/autoPick';
// Fonts are bundled so the board still looks right with no internet in the hall.
import '@fontsource/barlow/400.css';
import '@fontsource/barlow/600.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import './index.css';
import './phone.css';

// Auto-pick makes games by itself while an admin has it switched on.
startAutoPick();

// Browsers only allow sound after the page has been touched once.
window.addEventListener('pointerdown', unlockAudio, { once: true });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Dev only: lets scripts/help-shots.mjs set up a demo night for the How to use screenshots.
if (import.meta.env.DEV) {
  void Promise.all([import('./store/store'), import('./store/actions'), import('./dev/simulateNight')]).then(([store, actions, sim]) => {
    (window as unknown as { __oc: unknown }).__oc = { store: store.useStore, actions, simulateNight: sim.simulateNight };
  });
}
