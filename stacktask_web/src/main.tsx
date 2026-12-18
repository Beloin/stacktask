import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { App } from './app/App';
import { authStore } from './core/auth/authStore';
import { db } from './core/db/database';

if (import.meta.env.DEV) {
  (window as unknown as { __STACKTASK_E2E__?: unknown }).__STACKTASK_E2E__ = {
    setSession: (tokens: { access_token: string; refresh_token: string; user?: { id: string; email?: string; name?: string } }) => {
      authStore.setSession(tokens);
    },
    clearSession: () => authStore.clearSession(),
    closeDb: () => db.close(),
  };
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js');
  });
}

