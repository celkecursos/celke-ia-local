import { Status } from '@celke/kole-react';
import type { DocumentItem } from '../types/api';

type Severidade = 'success' | 'info' | 'warning' | 'danger' | 'neutral';

const LABELS: Record<DocumentItem['status'], { rotulo: string; severidade: Severidade }> = {
  pendente: { rotulo: 'Na fila', severidade: 'neutral' },
  processando: { rotulo: 'Processando', severidade: 'info' },
  pronto: { rotulo: 'Pronto', severidade: 'success' },
  erro: { rotulo: 'Erro', severidade: 'danger' },
};

/** Situação do documento como selo do Kole. */
export function DocumentStatusLabel({ document }: { document: DocumentItem }) {
  if (document.needs_reindex) return <Status label="Reprocessar" severity="warning" />;
  const { rotulo, severidade } = LABELS[document.status];
  return <Status label={rotulo} severity={severidade} />;
}

export function OnlineStatus({ online, rotulo }: { online: boolean; rotulo?: string }) {
  return <Status label={rotulo ?? (online ? 'Conectado' : 'Desconectado')} severity={online ? 'success' : 'danger'} />;
}
