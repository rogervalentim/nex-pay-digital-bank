import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { AuditLog, ConsignadoRequest, UserAccount } from '@nexpay/shared';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import AuditPage from '@/app/(backoffice)/auditoria/page';
import CreditDeskPage from '@/app/(backoffice)/credito/page';
import DashboardPage from '@/app/(backoffice)/dashboard/page';
import KycQueuePage from '@/app/(backoffice)/kyc/page';
import type { LiveQueryState, LiveSource } from '@/hooks/use-live-query';
import { auditLogSource } from '@/lib/firestore/audit';
import { creditQueueSource } from '@/lib/firestore/credit';
import { pendingKycSource } from '@/lib/firestore/kyc';
import { analyst, auditLog, loanRequest, pendingAccount } from '@/test/fixtures';

/** Estado devolvido pelo useLiveQuery mockado, por fonte. */
const liveStates = new Map<unknown, LiveQueryState<unknown>>();

jest.mock('@/hooks/use-live-query', () => ({
  useLiveQuery: (source: LiveSource<unknown>) =>
    liveStates.get(source) ?? { status: 'loading', data: [], error: null },
}));
jest.mock('@/components/providers/auth-provider', () => ({ useAnalyst: () => analyst }));
jest.mock('@/components/kyc/kyc-review-dialog', () => ({
  KycReviewDialog: ({ account, onDone }: { account: UserAccount; onDone: () => void }) => (
    <div data-testid="kyc-dialog">
      {account.fullName}
      <button onClick={onDone}>concluir</button>
    </div>
  ),
}));
jest.mock('@/components/credito/credit-review-dialog', () => ({
  CreditReviewDialog: ({ request, onDone }: { request: ConsignadoRequest; onDone: () => void }) => (
    <div data-testid="credit-dialog">
      {request.userName}
      <button onClick={onDone}>concluir</button>
    </div>
  ),
}));

function ready<T>(data: T[]): LiveQueryState<unknown> {
  return { status: 'ready', data, error: null };
}

beforeEach(() => {
  liveStates.clear();
});

describe('KycQueuePage', () => {
  it('lista a fila com CPF mascarado e situação do documento', () => {
    liveStates.set(
      pendingKycSource,
      ready([
        pendingAccount,
        { ...pendingAccount, uid: 'u2', fullName: 'João Souza', kycDocumentUrl: undefined },
      ]),
    );
    render(<KycQueuePage />);

    expect(screen.getByText('2 na fila')).toBeInTheDocument();
    const rows = screen.getAllByRole('row');
    expect(rows).toHaveLength(3);
    expect(rows[1]).toHaveTextContent('Maria da Silva');
    expect(rows[1]).toHaveTextContent('***.982.247-**');
    expect(rows[1]).toHaveTextContent('Enviado');
    expect(rows[2]).toHaveTextContent('Pendente');
  });

  it('abre e fecha a análise da conta selecionada', async () => {
    liveStates.set(pendingKycSource, ready([pendingAccount]));
    render(<KycQueuePage />);
    await userEvent.click(screen.getByRole('button', { name: /Analisar/ }));
    expect(screen.getByTestId('kyc-dialog')).toHaveTextContent('Maria da Silva');
    await userEvent.click(screen.getByRole('button', { name: 'concluir' }));
    expect(screen.queryByTestId('kyc-dialog')).not.toBeInTheDocument();
  });

  it('mostra carregamento, fila vazia e erro', () => {
    const { rerender } = render(<KycQueuePage />);
    expect(screen.getByLabelText('Carregando dados')).toBeInTheDocument();

    liveStates.set(pendingKycSource, ready([]));
    rerender(<KycQueuePage />);
    expect(screen.getByText('Nenhuma conta aguardando análise')).toBeInTheDocument();

    liveStates.set(pendingKycSource, { status: 'error', data: [], error: 'Sem permissão.' });
    rerender(<KycQueuePage />);
    expect(screen.getByRole('alert')).toHaveTextContent('Sem permissão.');
  });
});

describe('CreditDeskPage', () => {
  it('lista propostas com totais e abre a análise', async () => {
    liveStates.set(
      creditQueueSource,
      ready([loanRequest, { ...loanRequest, id: 'loan-2', requestedAmount: 500_000 }]),
    );
    render(<CreditDeskPage />);

    expect(screen.getByText('2 propostas')).toBeInTheDocument();
    expect(screen.getByText('R$ 15.000,00 solicitados')).toBeInTheDocument();
    const firstRow = screen.getAllByRole('row')[1];
    expect(firstRow).toHaveTextContent('R$ 10.000,00');
    expect(firstRow).toHaveTextContent('24x');
    expect(firstRow).toHaveTextContent('R$ 516,81');

    await userEvent.click(
      within(firstRow as HTMLElement).getByRole('button', { name: /Analisar/ }),
    );
    expect(screen.getByTestId('credit-dialog')).toHaveTextContent('Maria da Silva');
    await userEvent.click(screen.getByRole('button', { name: 'concluir' }));
    expect(screen.queryByTestId('credit-dialog')).not.toBeInTheDocument();
  });

  it('mostra fila vazia e erro', () => {
    liveStates.set(creditQueueSource, ready([]));
    const { rerender } = render(<CreditDeskPage />);
    expect(screen.getByText('Nenhuma proposta em análise')).toBeInTheDocument();

    liveStates.set(creditQueueSource, { status: 'error', data: [], error: 'Falhou.' });
    rerender(<CreditDeskPage />);
    expect(screen.getByRole('alert')).toHaveTextContent('Falhou.');
  });
});

describe('AuditPage', () => {
  const logs: AuditLog[] = [
    auditLog(),
    auditLog({
      id: 'kyc-u2',
      action: 'KYC_REJECTED',
      targetId: 'u2',
      accountId: 'u2',
      accountName: 'João Souza',
      analystId: 'analyst-2',
      analystLabel: 'beatriz@nexpay.dev',
      amount: undefined,
      notes: 'Documento ilegível',
      createdAt: '2026-11-20T15:00:00.000Z',
    }),
  ];

  beforeEach(() => {
    liveStates.set(auditLogSource, ready(logs));
  });

  it('lista os registros com ação, cliente, analista e valor', () => {
    render(<AuditPage />);
    expect(screen.getByText('2 de 2 registros')).toBeInTheDocument();
    const rows = screen.getAllByRole('row');
    expect(rows[1]).toHaveTextContent('Crédito aprovado');
    expect(rows[1]).toHaveTextContent('R$ 10.000,00');
    expect(rows[2]).toHaveTextContent('KYC reprovado');
    expect(rows[2]).toHaveTextContent('Documento ilegível');
  });

  it('filtra por ação, analista, texto e período e limpa os filtros', async () => {
    render(<AuditPage />);

    await userEvent.selectOptions(screen.getByLabelText('Ação'), 'KYC_REJECTED');
    expect(screen.getByText('1 de 2 registros')).toBeInTheDocument();
    expect(screen.queryByText('Maria da Silva')).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /Limpar filtros/ }));
    await userEvent.selectOptions(screen.getByLabelText('Analista'), 'analyst-1');
    expect(screen.getByText('1 de 2 registros')).toBeInTheDocument();
    expect(screen.getByText('Maria da Silva')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /Limpar filtros/ }));
    await userEvent.type(screen.getByLabelText('Buscar'), 'ILEGÍVEL');
    expect(screen.getByText('João Souza')).toBeInTheDocument();
    expect(screen.queryByText('Maria da Silva')).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /Limpar filtros/ }));
    await userEvent.type(screen.getByLabelText('De'), '2026-11-25');
    expect(screen.getByText('1 de 2 registros')).toBeInTheDocument();
    expect(screen.getByText('Maria da Silva')).toBeInTheDocument();

    await userEvent.type(screen.getByLabelText('Até'), '2026-11-26');
    expect(screen.getByText('Nenhum registro corresponde aos filtros')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /Limpar filtros/ }));
    expect(screen.getByText('2 de 2 registros')).toBeInTheDocument();
  });

  it('mostra estado vazio e erro', () => {
    liveStates.set(auditLogSource, ready([]));
    const { rerender } = render(<AuditPage />);
    expect(screen.getByText('Nenhuma decisão registrada')).toBeInTheDocument();

    liveStates.set(auditLogSource, { status: 'error', data: [], error: 'Sem permissão.' });
    rerender(<AuditPage />);
    expect(screen.getByRole('alert')).toHaveTextContent('Sem permissão.');
  });
});

describe('DashboardPage', () => {
  it('resume filas e decisões do dia', () => {
    const today = new Date().toISOString();
    liveStates.set(pendingKycSource, ready([pendingAccount, pendingAccount]));
    liveStates.set(creditQueueSource, ready([loanRequest]));
    liveStates.set(
      auditLogSource,
      ready([
        auditLog({ createdAt: today }),
        auditLog({ id: 'kyc-u3', action: 'KYC_APPROVED', amount: 10_000, createdAt: today }),
        auditLog({ id: 'old', createdAt: '2025-01-01T12:00:00.000Z' }),
      ]),
    );
    render(<DashboardPage />);

    expect(
      screen.getByText(`Olá, ${analyst.label}. Acompanhe as filas de análise em tempo real.`),
    ).toBeInTheDocument();
    const card = (title: string) => screen.getByText(title).closest('[class*="rounded-xl"]');
    expect(card('Contas aguardando KYC')).toHaveTextContent('2');
    expect(card('Propostas em análise')).toHaveTextContent('R$ 10.000,00 solicitados');
    expect(card('Decisões hoje')).toHaveTextContent('2');
    expect(card('Volume creditado hoje')).toHaveTextContent('R$ 10.100,00');
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
  });

  it('indica carregamento e indicadores indisponíveis', () => {
    liveStates.set(auditLogSource, { status: 'error', data: [], error: 'Falha na auditoria.' });
    render(<DashboardPage />);
    expect(screen.getByRole('alert')).toHaveTextContent('Falha na auditoria.');
    expect(screen.getAllByText('Indisponível')).toHaveLength(2);
  });

  it('mostra estado vazio sem decisões', () => {
    liveStates.set(auditLogSource, ready([]));
    render(<DashboardPage />);
    expect(screen.getByText('Nenhuma decisão registrada ainda')).toBeInTheDocument();
  });
});
