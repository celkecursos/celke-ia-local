import { Button, EmptyState } from '@celke/kole-react';
import { useNavigate } from 'react-router';

export function NotFoundPage() {
  const navigate = useNavigate();
  return (
    <EmptyState title="Página não encontrada" description="O endereço não existe nesta aplicação." icon="circle-question-mark">
      <Button label="Ir para o chat" icon="message-square" onClick={() => navigate('/')} />
    </EmptyState>
  );
}
