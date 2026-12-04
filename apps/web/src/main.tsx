import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ClerkProvider, Show, SignIn, UserButton } from '@clerk/react';
import { Projects } from './features/projects/Projects.js';
import './styles.css';
const key = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {key ? <ClerkProvider publishableKey={key}>
      <Show when="signed-out"><main className="grid min-h-screen place-items-center"><SignIn routing="hash" /></main></Show>
      <Show when="signed-in"><header className="flex items-center justify-between border-b border-slate-800 p-4"><span>ForgeCut</span><UserButton /></header><Projects /></Show>
    </ClerkProvider> : <main className="p-8"><h1>ForgeCut</h1><p>Set VITE_CLERK_PUBLISHABLE_KEY in the root .env to enable sign in.</p></main>}
  </StrictMode>,
);

