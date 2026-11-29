import {
  RowAction,
  Alert,
  Button,
  PageHeader,
  AttachmentField,
  Card,
  formatBytes,
  formatBrDateTime,
  Progress,
  Table,
  useConfirm,
  useToast,
  type Attachment,
  type AttachmentFieldRef,
  type Column,
} from '@celke/kole-react';
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { DocumentStatusLabel } from '../components/StatusLabel';
import { usePolling } from '../hooks/usePolling';
import { api, uploadDocument } from '../services/api';
import type { DocumentItem } from '../types/api';

// Mesmo limite do backend (MAX_UPLOAD_MB) e do nginx (client_max_body_size).
const MAX_MB = Number(import.meta.env.VITE_MAX_UPLOAD_MB ?? 25);

interface UploadState {
  name: string;
  percent: number;
}

export function DocumentsPage() {
  const toast = useToast();
  const confirmar = useConfirm();
  const navigate = useNavigate();
  const anexoRef = useRef<AttachmentFieldRef>(null);
  const [selected, setSelected] = useState<Attachment[]>([]);
  const [upload, setUpload] = useState<UploadState | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [processing, setProcessing] = useState(false);
  const docs = usePolling(
    async () => {
      const items = await api.documents();
      setProcessing(items.some((d) => d.status === 'pendente' || d.status === 'processando'));
      return items;
    },
    2000,
    processing,
  );

  async function sendFiles() {
    const files = selected.map((a) => anexoRef.current?.getFile(a)).filter((f): f is File => !!f);
    for (const file of files) {
      setUpload({ name: file.name, percent: 0 });
      try {
        await uploadDocument(file, (percent) => setUpload({ name: file.name, percent }));
        toast.success('PDF enviado', `${file.name} está sendo processado.`);
      } catch (e) {
        toast.danger(`Não foi possível enviar ${file.name}`, e instanceof Error ? e.message : undefined);
      }
    }
    setUpload(null);
    setSelected([]);
    await docs.reload();
    setProcessing(true);
  }

  async function remove(doc: DocumentItem) {
    const ok = await confirmar.remove({
      title: 'Excluir documento?',
      message: `"${doc.filename}" e todos os trechos indexados serão removidos. Esta ação não pode ser desfeita.`,
    });
    if (!ok) return;
    setBusyId(doc.id);
    try {
      await api.deleteDocument(doc.id);
      toast.success('Documento excluído');
      await docs.reload();
    } catch (e) {
      toast.danger('Não foi possível excluir', e instanceof Error ? e.message : undefined);
    } finally {
      setBusyId(null);
    }
  }

  async function reprocess(doc: DocumentItem) {
    setBusyId(doc.id);
    try {
      await api.reprocess(doc.id);
      toast.info('Reprocessando', doc.filename);
      setProcessing(true);
      await docs.reload();
    } catch (e) {
      toast.danger('Não foi possível reprocessar', e instanceof Error ? e.message : undefined);
    } finally {
      setBusyId(null);
    }
  }

  const columns: Column<DocumentItem>[] = [
    {
      field: 'filename',
      label: 'Arquivo',
      featured: true,
      render: (d) => (
        <div className="app-doc-nome">
          <span>{d.filename}</span>
          {d.status === 'erro' && d.error_message && <small className="app-doc-erro">{d.error_message}</small>}
          {d.needs_reindex && <small className="app-doc-erro">Indexado com outro modelo de embeddings.</small>}
        </div>
      ),
    },
    { field: 'size_bytes', label: 'Tamanho', align: 'right', format: (v) => formatBytes(Number(v)) },
    { field: 'page_count', label: 'Páginas', align: 'right', format: (v) => (v == null ? '–' : String(v)) },
    { field: 'created_at', label: 'Enviado em', format: (v) => formatBrDateTime(new Date(String(v))) },
    { field: 'status', label: 'Situação', render: (d) => <DocumentStatusLabel document={d} /> },
  ];

  return (
    <div className="app-pagina">
      <PageHeader title="Documentos" icon="file-text" breadcrumb>
        Envie PDFs com texto selecionável. Cada arquivo é dividido em trechos e indexado para o chat.
      </PageHeader>

      <Card title="Enviar PDFs">
        <AttachmentField
          ref={anexoRef}
          label="Arquivos PDF"
          tooltip={`Até ${MAX_MB} MB por arquivo. PDFs digitalizados como imagem não são lidos (sem OCR).`}
          accept="application/pdf,.pdf"
          maxSize={MAX_MB * 1024 * 1024}
          value={selected}
          onChange={setSelected}
          disabled={!!upload}
        />
        {upload && (
          <div className="app-upload">
            <span>Enviando {upload.name}</span>
            <Progress value={upload.percent} showValue="end" label={`Envio de ${upload.name}`} />
          </div>
        )}
        <div className="app-acoes">
          <Button
            label={selected.length > 1 ? `Enviar ${selected.length} arquivos` : 'Enviar'}
            icon="cloud-upload"
            disabled={!selected.length}
            loading={!!upload}
            onClick={sendFiles}
          />
        </div>
      </Card>

      {docs.error && !docs.data && (
        <Alert severity="danger" title="Não foi possível carregar os documentos" message={docs.error.message} />
      )}

      <Card title="Documentos cadastrados" noBodyPadding>
        <Table
          columns={columns}
          rows={docs.data ?? []}
          loading={docs.loading}
          error={docs.error && !!docs.data ? docs.error.message : undefined}
          onReload={docs.reload}
          emptyTitle="Nenhum documento ainda"
          emptyDescription="Envie um PDF acima para começar."
          emptyIcon="file-text"
          actions={(d) => (
            <>
              {d.status === 'pronto' && !d.needs_reindex && (
                <RowAction icon="message-square" label="Conversar" severity="primary" onClick={() => navigate(`/?doc=${d.id}`)} />
              )}
              {(d.status === 'erro' || d.needs_reindex) && (
                <RowAction icon="refresh-cw" label="Reprocessar" loading={busyId === d.id} onClick={() => reprocess(d)} />
              )}
              <RowAction
                icon="trash-2"
                label="Excluir"
                severity="danger"
                disabled={d.status === 'processando'}
                loading={busyId === d.id}
                onClick={() => remove(d)}
              />
            </>
          )}
        />
      </Card>
    </div>
  );
}
