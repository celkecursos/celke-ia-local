import { AppShell } from '@celke/kole-react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router';

const NAV = [
  {
    items: [
      { label: 'Chat', icon: 'message-square', route: '/' },
      { label: 'Documentos', icon: 'file-text', route: '/documentos' },
      { label: 'Status', icon: 'activity', route: '/status' },
    ],
  },
];

export function AppLayout() {
  const { pathname } = useLocation();
  const navigate = useNavigate();

  return (
    <AppShell
      brand={{ name: 'Celke IA Local', subtitle: 'Chat com seus PDFs', logo: '/logo.svg', href: '/' }}
      nav={NAV}
      currentRoute={pathname}
      onNavigate={(rota) => navigate(rota)}
      renderLink={(p) => (
        <Link to={p.href} className={p.className} onClick={p.onClick} aria-current={p['aria-current']}>
          {p.children}
        </Link>
      )}
      search={false}
      version="1.0.0"
      footer={<span>Celke IA Local · os modelos rodam no seu computador com o Ollama</span>}
    >
      <Outlet />
    </AppShell>
  );
}
