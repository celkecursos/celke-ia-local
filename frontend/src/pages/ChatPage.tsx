import {
  Alert,
  Button,
  PageHeader,
  MessageInput,
  MultiSelectField,
  Chat,
  Chip,
  Dialog,
  ListItem,
  List,
  DropdownMenu,
  Message,
  Sources,
  EmptyState,
  formatBrDateTime,
  useConfirm,
  useToast,
} from '@celke/kole-react';
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { usePolling } from '../hooks/usePolling';
import { ApiError, api, streamChat } from '../services/api';
import type { AnswerKind, Source, StoredMessage } from '../types/api';

const WEB_SEARCH_NOTICE = 'Só a pergunta é enviada ao buscador. Os seus PDFs continuam no computador.';

function hostOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

function toReference(s: Source, i: number) {
  const base = { id: `${s.document_id ?? s.url}-${i}`, title: `[${i + 1}] ${s.filename}`, excerpt: s.excerpt };
  return s.kind === 'web' && s.url
    ? { ...base, detail: hostOf(s.url), href: s.url }
    : { ...base, detail: `Página ${s.page}` };
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  state: 'done' | 'generating' | 'error';
  sources?: Source[];
  /** O modelo está raciocinando antes de responder. */
  thinking?: boolean;
  /** A busca na internet está em andamento. */
  searching?: boolean;
  answerKind?: AnswerKind;
  error?: string;
  createdAt: Date;
}

const newId = () => crypto.randomUUID();

function fromStored(m: StoredMessage): ChatMessage {
  return {
    id: m.id,
    role: m.role,
    content: m.content,
    state: m.state === 'erro' ? 'error' : 'done',
    sources: m.sources,
    answerKind: m.answer_kind,
    error: m.error_message ?? undefined,
    createdAt: new Date(m.created_at),
  };
}

export function ChatPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const confirmar = useConfirm();
  const [params, setParams] = useSearchParams();
  const conversationParam = params.get('conversa');
  const documents = usePolling(api.chatDocuments, 0);
  const conversations = usePolling(api.conversations, 0);
  const [selectedIds, setSelectedIds] = useState<string[]>(() => params.getAll('doc'));
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState('');
  // Começa em Documentos: nada vai para a internet sem a pessoa escolher.
  const [answerFrom, setAnswerFrom] = useState<'documents' | 'web'>('documents');
  const [listOpen, setListOpen] = useState(false);
  const [loadingConversation, setLoadingConversation] = useState(false);
  const [loadError, setLoadError] = useState<string>();
  const abortRef = useRef<AbortController | null>(null);
  // Conversa cujas mensagens estão na tela (a da URL, depois de carregada).
  const currentRef = useRef<string | null>(null);
  const generating = messages.some((m) => m.state === 'generating');
  const current = conversations.data?.find((c) => c.id === conversationParam);

  // Documento escolhido que não existe mais (ou ainda não está pronto) sai da seleção.
  useEffect(() => {
    if (!documents.data) return;
    const valid = new Set(documents.data.map((d) => d.id));
    if (selectedIds.every((id) => valid.has(id))) return;
    setSelectedIds((ids) => ids.filter((id) => valid.has(id)));
  }, [documents.data, selectedIds]);

  // A conversa da URL: abre ao recarregar a página ou ao escolher na lista.
  useEffect(() => {
    if (conversationParam === currentRef.current) return;
    abortRef.current?.abort();
    currentRef.current = conversationParam;
    setLoadError(undefined);
    setAnswerFrom('documents');
    if (!conversationParam) {
      setMessages([]);
      return;
    }
    let cancelled = false;
    setLoadingConversation(true);
    setMessages([]);
    // Conversa aberta começa sem documentos: a pessoa escolhe os da próxima pergunta.
    setSelectedIds([]);
    api
      .conversation(conversationParam)
      .then((c) => {
        if (cancelled) return;
        setMessages(c.messages.map(fromStored));
      })
      .catch((e) => {
        if (cancelled) return;
        currentRef.current = null;
        setLoadError(e instanceof ApiError ? e.message : 'Não foi possível abrir a conversa.');
      })
      .finally(() => {
        if (!cancelled) setLoadingConversation(false);
      });
    return () => {
      cancelled = true;
    };
  }, [conversationParam]);

  useEffect(() => () => abortRef.current?.abort(), []);

  function patch(id: string, change: Partial<ChatMessage> | ((m: ChatMessage) => Partial<ChatMessage>)) {
    setMessages((list) =>
      list.map((m) => (m.id === id ? { ...m, ...(typeof change === 'function' ? change(m) : change) } : m)),
    );
  }

  async function ask(question: string, assistantId: string, retry = false, webSearch = false) {
    const controller = new AbortController();
    abortRef.current = controller;
    const body = {
      question,
      document_ids: selectedIds,
      conversation_id: currentRef.current ?? undefined,
      retry,
      web_search: webSearch,
    };
    try {
      for await (const event of streamChat(body, controller.signal)) {
        if (controller.signal.aborted) break;
        if (event.type === 'conversation') {
          if (currentRef.current !== event.id) {
            // A conversa nova vai para a URL: recarregar a página continua nela.
            currentRef.current = event.id;
            setParams({ conversa: event.id }, { replace: true });
          }
        } else if (event.type === 'searching') patch(assistantId, { searching: true });
        else if (event.type === 'sources') patch(assistantId, { sources: event.sources, searching: false });
        else if (event.type === 'not_found') patch(assistantId, { answerKind: 'not_found' });
        else if (event.type === 'thinking') patch(assistantId, { thinking: true });
        else if (event.type === 'token') patch(assistantId, (m) => ({ content: m.content + event.text }));
        else if (event.type === 'error') {
          patch(assistantId, { state: 'error', error: event.message });
          return;
        } else if (event.type === 'done') break;
      }
      patch(assistantId, (m) => ({
        state: 'done',
        content: m.content || (controller.signal.aborted ? 'Resposta interrompida.' : m.content),
      }));
    } catch (e) {
      if (controller.signal.aborted) {
        patch(assistantId, (m) => ({ state: 'done', content: m.content || 'Resposta interrompida.' }));
      } else {
        patch(assistantId, {
          state: 'error',
          error: e instanceof ApiError ? e.message : 'Não foi possível obter a resposta.',
        });
      }
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      void conversations.reload();
    }
  }

  function send(question: string, webSearch = false) {
    if ((!webSearch && !selectedIds.length) || generating) return;
    const assistantId = newId();
    const now = new Date();
    setMessages((list) => [
      ...list,
      { id: newId(), role: 'user', content: question, state: 'done', createdAt: now },
      {
        id: assistantId,
        role: 'assistant',
        content: '',
        state: 'generating',
        answerKind: webSearch ? 'web' : 'documents',
        createdAt: now,
      },
    ]);
    void ask(question, assistantId, false, webSearch);
  }

  /** A pessoa pediu: repete a pergunta da resposta na busca na internet. */
  function searchWeb(index: number) {
    const question = messages[index - 1]?.content;
    if (question) send(question, true);
  }

  /** Só a última resposta, que deu erro: o backend refaz a mesma pergunta. */
  function retry(message: ChatMessage) {
    const question = [...messages].reverse().find((m) => m.role === 'user')?.content;
    if (!question || generating) return;
    patch(message.id, { state: 'generating', content: '', thinking: false, error: undefined, sources: undefined });
    void ask(question, message.id, true, message.answerKind === 'web');
  }

  function openConversation(id: string | null) {
    setListOpen(false);
    setText('');
    setParams(id ? { conversa: id } : {});
  }

  async function removeConversation() {
    if (!conversationParam) return;
    const ok = await confirmar.remove({
      title: 'Excluir conversa?',
      message: `"${current?.title ?? 'Esta conversa'}" e todas as mensagens serão removidas. Os documentos continuam.`,
    });
    if (!ok) return;
    try {
      await api.deleteConversation(conversationParam);
      toast.success('Conversa excluída');
      openConversation(null);
      await conversations.reload();
    } catch (e) {
      toast.danger('Não foi possível excluir', e instanceof Error ? e.message : undefined);
    }
  }

  const options = (documents.data ?? []).map((d) => ({ value: d.id, label: d.filename }));
  const noDocuments = documents.data && documents.data.length === 0;
  const useWeb = answerFrom === 'web';

  return (
    <div className="app-chat">
      <PageHeader
        className="app-chat-cabecalho"
        title={current?.title ?? 'Chat'}
        icon="message-square"
        actions={
          <>
            <Button
              label="Conversas"
              icon="history"
              severity="secondary"
              disabled={generating}
              onClick={() => {
                setListOpen(true);
                void conversations.reload();
              }}
            />
            {conversationParam && (
              <Button
                label="Excluir"
                icon="trash-2"
                severity="secondary"
                disabled={generating}
                onClick={() => void removeConversation()}
              />
            )}
            <Button
              label="Nova conversa"
              icon="plus"
              severity="secondary"
              disabled={(!messages.length && !conversationParam) || generating}
              onClick={() => openConversation(null)}
            />
          </>
        }
      />

      <Dialog
        open={listOpen}
        onClose={() => setListOpen(false)}
        title="Conversas"
        subtitle="Da mais recente para a mais antiga"
        icon="history"
        appearance="side"
      >
        {conversations.error ? (
          <Alert severity="danger" title="Não foi possível carregar as conversas" message={conversations.error.message} />
        ) : conversations.data?.length ? (
          <List label="Conversas salvas">
            {conversations.data.map((c) => (
              <ListItem
                key={c.id}
                title={c.title}
                icon="message-square"
                active={c.id === conversationParam}
                onClick={() => openConversation(c.id)}
              >
                {formatBrDateTime(new Date(c.updated_at))}
              </ListItem>
            ))}
          </List>
        ) : (
          <EmptyState
            title={conversations.loading ? 'Carregando…' : 'Nenhuma conversa ainda'}
            description="As conversas ficam salvas aqui assim que você faz a primeira pergunta."
            icon="history"
          />
        )}
      </Dialog>

      {loadError && (
        <Alert
          severity="danger"
          title="Não foi possível abrir a conversa"
          message={loadError}
          actions={<Button label="Nova conversa" size="small" onClick={() => openConversation(null)} />}
        />
      )}

      {documents.error && (
        <Alert
          severity="danger"
          title="Não foi possível carregar os documentos"
          message={documents.error.message}
          actions={<Button label="Tentar de novo" size="small" onClick={documents.reload} />}
        />
      )}

      {noDocuments ? (
        <EmptyState title="Nenhum documento pronto" description="Envie um PDF e aguarde o processamento para conversar sobre ele." icon="file-text">
          <Button label="Enviar PDF" icon="upload" onClick={() => navigate('/documentos')} />
        </EmptyState>
      ) : (
        <>
          <div className="app-chat-documentos">
            <MultiSelectField
              label="Documentos da pergunta"
              tooltip="As respostas usam só os documentos escolhidos, a não ser que você peça para pesquisar na internet."
              placeholder={documents.loading ? 'Carregando…' : 'Escolha um ou mais documentos'}
              options={options}
              value={selectedIds}
              onChange={setSelectedIds}
              withSearch
              clearButton
            />
            <Button
              label="Selecionar todos"
              icon="check"
              severity="secondary"
              disabled={!options.length || selectedIds.length === options.length}
              onClick={() => setSelectedIds(options.map((o) => o.value))}
            />
          </div>
          <div className="app-chat-conversa">
            <Chat
              label="Conversa com os documentos"
              maxWidth="52rem"
              empty={
                loadingConversation ? (
                  <EmptyState title="Abrindo a conversa…" icon="history" />
                ) : (
                  <EmptyState
                    title="Pergunte sobre seus documentos"
                    description="Escolha os documentos acima e escreva uma pergunta. A primeira resposta demora mais: o modelo é carregado na memória."
                    icon="bot"
                  />
                )
              }
              field={
                <MessageInput
                  value={text}
                  onChange={setText}
                  onSend={(question) => {
                    setText('');
                    send(question, useWeb);
                  }}
                  generating={generating}
                  onStop={() => abortRef.current?.abort()}
                  disabled={(!useWeb && !selectedIds.length) || loadingConversation}
                  placeholder={
                    useWeb
                      ? 'Escreva sua pergunta (será enviada ao buscador)'
                      : selectedIds.length
                        ? 'Escreva sua pergunta'
                        : 'Escolha ao menos um documento'
                  }
                  maxChars={4000}
                  extraActions={
                    <div className="app-campo-opcoes">
                      <DropdownMenu
                        icon="plus"
                        aria-label="Mais opções"
                        tooltip="Mais opções"
                        noArrow
                        severity="secondary"
                        appearance="ghost"
                        format="pill"
                        direction="top"
                        align="start"
                        menuWidth="16rem"
                        disabled={generating}
                        items={[
                          { type: 'title', label: 'Responder com' },
                          { id: 'documents', label: 'Documentos', icon: 'file-text', active: !useWeb },
                          { id: 'web', label: 'Busca na internet', icon: 'globe', active: useWeb },
                          { type: 'divider' },
                          { id: 'upload', label: 'Enviar PDF', icon: 'upload' },
                        ]}
                        onSelect={(id) => {
                          if (id === 'upload') navigate('/documentos');
                          else setAnswerFrom(id === 'web' ? 'web' : 'documents');
                        }}
                      />
                      {useWeb && (
                        <Chip
                          label="Busca na internet"
                          onRemove={generating ? undefined : () => setAnswerFrom('documents')}
                        />
                      )}
                    </div>
                  }
                />
              }
            >
              {messages.map((m, index) => {
                if (m.role === 'user') {
                  return (
                    <Message key={m.id} author="user" name="Você" time={m.createdAt}>
                      {m.content}
                    </Message>
                  );
                }
                const isWeb = m.answerKind === 'web';
                // Só a última resposta oferece a busca, e nunca durante a geração.
                const canSearchWeb = index === messages.length - 1 && m.state === 'done' && !isWeb;
                const offerProminently = canSearchWeb && m.answerKind === 'not_found';
                return (
                  <Message
                    key={m.id}
                    author="assistant"
                    name={isWeb ? 'Celke IA · Resposta da internet' : 'Celke IA'}
                    avatar={<span className="app-avatar-ia" aria-hidden="true">IA</span>}
                    state={m.state}
                    error={m.error}
                    onRetry={index === messages.length - 1 ? () => retry(m) : undefined}
                    copyable
                    actions={
                      canSearchWeb && !offerProminently ? (
                        <Button
                          label="Pesquisar na internet"
                          icon="globe"
                          size="small"
                          severity="secondary"
                          title={WEB_SEARCH_NOTICE}
                          onClick={() => searchWeb(index)}
                        />
                      ) : undefined
                    }
                    footer={
                      m.sources?.length || offerProminently ? (
                        <>
                          {m.sources?.length ? <Sources items={m.sources.map(toReference)} /> : null}
                          {offerProminently && (
                            <Alert
                              severity="info"
                              title="Os documentos não têm essa resposta"
                              message={WEB_SEARCH_NOTICE}
                              actionsPosition="below"
                              actions={
                                <Button
                                  label="Pesquisar na internet"
                                  icon="globe"
                                  size="small"
                                  onClick={() => searchWeb(index)}
                                />
                              }
                            />
                          )}
                        </>
                      ) : undefined
                    }
                  >
                    {m.content ||
                      (m.state === 'generating' && m.searching ? (
                        <span className="app-pensando">Pesquisando na internet…</span>
                      ) : m.state === 'generating' && m.thinking ? (
                        <span className="app-pensando">
                          {isWeb ? 'Analisando os resultados da internet…' : 'Analisando os trechos dos documentos…'}
                        </span>
                      ) : undefined)}
                  </Message>
                );
              })}
            </Chat>
          </div>
        </>
      )}
    </div>
  );
}
