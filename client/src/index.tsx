import React from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { startSync } from './app/Socket/sync';

startSync();

createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

// Clean up any service worker registered by older versions of the app.
if ('serviceWorker' in navigator) {
  navigator.serviceWorker
    .getRegistrations()
    .then((regs) => regs.forEach((reg) => reg.unregister()));
}
