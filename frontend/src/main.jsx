import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { ReactLenis } from 'lenis/react';
import 'lenis/dist/lenis.css';
import { initSentry } from './sentry';

// Sentry is env-gated: with no VITE_SENTRY_DSN set this is a no-op.
initSentry();

// After a redeploy, an old tab can request a lazy chunk that no longer
// exists and crash on navigation. Reload once to pick up the new build.
window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
  if (!sessionStorage.getItem('chunk-reload')) {
    sessionStorage.setItem('chunk-reload', '1');
    window.location.reload();
  }
});
window.addEventListener('load', () => {
  setTimeout(() => sessionStorage.removeItem('chunk-reload'), 10000);
});

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ReactLenis root options={{ lerp: 0.1, anchors: true }}>
      <App />
    </ReactLenis>
  </React.StrictMode>
);
