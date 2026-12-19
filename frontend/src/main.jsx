import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import '@fontsource-variable/source-serif-4';
import '@fontsource-variable/jetbrains-mono';
import './index.css';
import { CaseStoreProvider } from './state/CaseStore.jsx';
import App from './App.jsx';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <CaseStoreProvider>
      <App />
    </CaseStoreProvider>
  </StrictMode>,
);
