import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { initBridge } from './bridge';
import './index.css';
import { App } from './App';

initBridge().catch((error) => {
  console.error('Failed to initialize bridge:', error);
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
