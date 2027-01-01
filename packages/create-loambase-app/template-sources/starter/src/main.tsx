import React, { Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { LoambaseProvider } from '@loambase/osdk-react';
import { App } from './App';
import { STARTER_FIXTURES } from './fixtures';

const Devtools = import.meta.env.DEV
  ? React.lazy(() =>
      import('@loambase/osdk-react/devtools').then((m) => ({
        default: m.LoambaseDevtools,
      })),
    )
  : null;

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <LoambaseProvider fixtures={STARTER_FIXTURES}>
      <App />
      {Devtools && (
        <Suspense fallback={null}>
          <Devtools />
        </Suspense>
      )}
    </LoambaseProvider>
  </React.StrictMode>,
);
