// Auto-reload once when a new deploy replaces lazy-loaded Vite chunks
const reloadOnceForStaleChunk = () => {
  const key = "agentx_chunk_reload";
  const last = Number(sessionStorage.getItem(key) || "0");
  if (Date.now() - last > 15000) {
    sessionStorage.setItem(key, String(Date.now()));
    window.location.reload();
  }
};
window.addEventListener("vite:preloadError", (event) => {
  event.preventDefault();
  reloadOnceForStaleChunk();
});
window.addEventListener("unhandledrejection", (event) => {
  const msg = String(event.reason?.message || event.reason || "");
  if (msg.includes("Failed to fetch dynamically imported module") || msg.includes("Importing a module script failed")) {
    reloadOnceForStaleChunk();
  }
});

import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);

const splash = document.getElementById('agentx-splash');
if (splash) {
  window.requestAnimationFrame(() => {
    setTimeout(() => {
      splash.classList.add('is-hidden');
      setTimeout(() => splash.remove(), 400);
    }, 220);
  });
}

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  });
}
