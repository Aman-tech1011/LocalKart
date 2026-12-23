import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { ReactLenis } from 'lenis/react';
import 'lenis/dist/lenis.css';
import { initSentry } from './sentry';

// Sentry is env-gated: with no VITE_SENTRY_DSN set this is a no-op.
initSentry();

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ReactLenis root options={{ lerp: 0.1, anchors: true }}>
      <App />
    </ReactLenis>
  </React.StrictMode>
);
