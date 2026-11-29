import '@celke/kole-react/styles.css';
import './styles.css';
import { UiProvider, registerIcons } from '@celke/kole-react';
import { Activity, Bot, Cpu, Database, Globe, Server } from 'lucide-react';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router';
import { router } from './router';

// Ícones usados pelo nome que não vêm registrados no Kole
registerIcons({ activity: Activity, bot: Bot, cpu: Cpu, database: Database, globe: Globe, server: Server });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <UiProvider defaultLanguage="pt-BR">
      <RouterProvider router={router} />
    </UiProvider>
  </StrictMode>,
);
