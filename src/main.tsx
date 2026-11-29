import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { loadConfig } from './config';
import { liveChain } from './chain/live';
import './styles.css';

const root = createRoot(document.getElementById('root')!);
loadConfig().then(
  (cfg) =>
    root.render(
      <StrictMode>
        <App cfg={cfg} chain={liveChain(cfg)} />
      </StrictMode>,
    ),
  (e: Error) => root.render(<p style={{ padding: 24 }}>Could not start: {e.message}</p>),
);
