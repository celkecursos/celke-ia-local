import { Alert, Button, PageHeader, Card, Stat, StatGroup } from '@celke/kole-react';
import { useNavigate } from 'react-router';
import { OnlineStatus } from '../components/StatusLabel';
import { usePolling } from '../hooks/usePolling';
import { api } from '../services/api';

export function StatusPage() {
  const navigate = useNavigate();
  const stats = usePolling(api.stats, 5000);
  const status = usePolling(api.status, 10000);
  const s = status.data;
  const modelsMissing = s?.ollama.online && !(s.ollama.chat_model.installed && s.ollama.embedding_model.installed);

  return (
    <div className="app-pagina">
      <PageHeader
        title="Status"
        icon="activity"
        actions={
          <>
            <Button label="Enviar PDF" icon="upload" onClick={() => navigate('/documentos')} />
            <Button label="Iniciar conversa" icon="message-square" severity="secondary" onClick={() => navigate('/')} />
          </>
        }
      >
        Situação dos documentos e dos serviços. As respostas são geradas por um modelo de IA rodando no seu computador.
      </PageHeader>

      {stats.error && <Alert severity="danger" title="Não foi possível carregar os números" message={stats.error.message} />}
      {s && !s.ollama.online && (
        <Alert
          severity="danger"
          title="Ollama desconectado"
          message={s.ollama.error ?? 'Verifique o container do Ollama: docker compose logs ollama'}
        />
      )}
      {modelsMissing && (
        <Alert
          severity="warning"
          title="Modelos ainda não instalados"
          message="O download inicial dos modelos pode levar alguns minutos. Acompanhe com: docker compose logs -f ollama-init"
        />
      )}

      <StatGroup>
        <Stat label="Documentos cadastrados" value={stats.data?.total ?? '–'} icon="file-text" loading={stats.loading} />
        <Stat
          label="Prontos para o chat"
          value={stats.data?.ready ?? '–'}
          icon="circle-check"
          color="var(--success-solid)"
          loading={stats.loading}
        />
        <Stat
          label="Processando"
          value={stats.data?.processing ?? '–'}
          icon="loader-circle"
          color="var(--info-solid)"
          loading={stats.loading}
        />
        <Stat
          label="Com erro"
          value={stats.data?.error ?? '–'}
          icon="triangle-alert"
          color="var(--danger-solid)"
          loading={stats.loading}
        />
      </StatGroup>

      <Card title="Serviços" subtitle="Atualizado a cada 10 segundos">
        {status.error ? (
          <Alert severity="danger" title="Backend indisponível" message={status.error.message} />
        ) : (
          <ul className="app-lista-servicos">
            <li>
              <span>Backend (API)</span>
              <OnlineStatus online={!!s?.backend.online} rotulo={s ? undefined : 'Verificando'} />
            </li>
            <li>
              <span>Ollama</span>
              <OnlineStatus online={!!s?.ollama.online} rotulo={s ? undefined : 'Verificando'} />
            </li>
            <li>
              <span>
                Modelo de chat <code>{s?.ollama.chat_model.name}</code>
              </span>
              <OnlineStatus online={!!s?.ollama.chat_model.installed} rotulo={s?.ollama.chat_model.installed ? 'Instalado' : 'Ausente'} />
            </li>
            <li>
              <span>
                Modelo de embeddings <code>{s?.ollama.embedding_model.name}</code>
              </span>
              <OnlineStatus
                online={!!s?.ollama.embedding_model.installed}
                rotulo={s?.ollama.embedding_model.installed ? 'Instalado' : 'Ausente'}
              />
            </li>
            <li>
              <span>ChromaDB (banco vetorial)</span>
              <OnlineStatus online={!!s?.vector_store.online} rotulo={s ? undefined : 'Verificando'} />
            </li>
            <li>
              <span>PostgreSQL (documentos e conversas)</span>
              <OnlineStatus online={!!s?.database.online} rotulo={s ? undefined : 'Verificando'} />
            </li>
            <li>
              <span>SearXNG (busca na internet, só quando você pede)</span>
              <OnlineStatus online={!!s?.web_search.online} rotulo={s ? undefined : 'Verificando'} />
            </li>
          </ul>
        )}
      </Card>
    </div>
  );
}
