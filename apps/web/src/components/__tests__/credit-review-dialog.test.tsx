import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { CreditReviewDialog } from '@/components/credito/credit-review-dialog';
import { Dialog } from '@/components/ui/dialog';
import type { CreditReviewContext } from '@/lib/firestore/credit';
import { analyst, approvedAccount, loanRequest } from '@/test/fixtures';

const mockFetchContext = jest.fn<(...args: unknown[]) => Promise<CreditReviewContext>>();
const mockApprove = jest.fn<(...args: unknown[]) => Promise<void>>();
const mockReject = jest.fn<(...args: unknown[]) => Promise<void>>();
const mockToastSuccess = jest.fn();
const mockToastError = jest.fn();

jest.mock('@/lib/firestore/credit', () => ({
  fetchCreditReviewContext: (...args: unknown[]) => mockFetchContext(...args),
  approveConsignado: (...args: unknown[]) => mockApprove(...args),
  rejectConsignado: (...args: unknown[]) => mockReject(...args),
}));
jest.mock('@/lib/firebase', () => ({ getFirebase: () => ({ db: 'fake-db' }) }));
jest.mock('@/components/providers/auth-provider', () => ({ useAnalyst: () => analyst }));
jest.mock('sonner', () => ({
  toast: {
    success: (...args: unknown[]) => mockToastSuccess(...args),
    error: (...args: unknown[]) => mockToastError(...args),
  },
}));

const onDone = jest.fn();

function renderDialog() {
  return render(
    <Dialog open>
      <CreditReviewDialog request={loanRequest} onDone={onDone} />
    </Dialog>,
  );
}

beforeEach(() => {
  mockFetchContext
    .mockReset()
    .mockResolvedValue({ account: approvedAccount, committedInstallments: 0 });
  mockApprove.mockReset().mockResolvedValue();
  mockReject.mockReset().mockResolvedValue();
  mockToastSuccess.mockReset();
  mockToastError.mockReset();
  onDone.mockReset();
});

describe('CreditReviewDialog', () => {
  it('carrega o contexto do cliente e exibe simulação e margem', async () => {
    renderDialog();
    expect(mockFetchContext).toHaveBeenCalledWith('fake-db', 'user-123', 'loan-1');

    const margin = await screen.findByRole('region', { name: 'Margem consignável' });
    expect(margin).toHaveTextContent('Limite (35%)R$ 1.050,00');
    expect(margin).toHaveTextContent('Já comprometidoR$ 0,00');
    expect(margin).toHaveTextContent('DisponívelR$ 1.050,00');
    expect(within(margin).getByRole('meter')).toHaveAttribute('aria-valuenow', '51681');
    expect(margin).toHaveTextContent('17,23% da renda comprometida');

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('R$ 10.000,00');
    expect(dialog).toHaveTextContent('24 meses');
    expect(dialog).toHaveTextContent('R$ 516,81');
    expect(dialog).toHaveTextContent('Máximo neste prazo');
  });

  it('aprova com observação opcional', async () => {
    renderDialog();
    const approve = await screen.findByRole('button', { name: /Aprovar e liberar R\$ 10.000,00/ });
    await userEvent.type(screen.getByLabelText('Observação (opcional)'), 'Margem livre');
    await userEvent.click(approve);

    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(mockApprove).toHaveBeenCalledWith('fake-db', 'loan-1', analyst, 'Margem livre');
    expect(mockToastSuccess).toHaveBeenCalledWith('Crédito de R$ 10.000,00 aprovado', {
      description: 'Valor creditado na conta de Maria da Silva.',
    });
  });

  it('envia observação vazia como undefined e trata falha', async () => {
    mockApprove.mockRejectedValue(new Error('offline'));
    renderDialog();
    await userEvent.click(await screen.findByRole('button', { name: /Aprovar e liberar/ }));

    await waitFor(() => expect(mockToastError).toHaveBeenCalled());
    expect(mockApprove).toHaveBeenCalledWith('fake-db', 'loan-1', analyst, undefined);
    expect(onDone).not.toHaveBeenCalled();
  });

  it('bloqueia a aprovação quando a margem já está comprometida', async () => {
    mockFetchContext.mockResolvedValue({ account: approvedAccount, committedInstallments: 60_000 });
    renderDialog();

    expect(
      await screen.findByText('Aprovação bloqueada pelas regras de crédito'),
    ).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toHaveTextContent('excede a margem');
    expect(screen.queryByRole('button', { name: /Aprovar e liberar/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Reprovar proposta/ })).toBeEnabled();
  });

  it('informa falha ao carregar os dados do cliente', async () => {
    mockFetchContext.mockRejectedValue(new Error('offline'));
    renderDialog();
    expect(
      await screen.findByText('Não foi possível carregar os dados do cliente'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Aprovar e liberar/ })).not.toBeInTheDocument();
  });

  it('reprova com justificativa obrigatória', async () => {
    renderDialog();
    await userEvent.click(await screen.findByRole('button', { name: /Reprovar proposta/ }));
    await userEvent.click(screen.getByRole('button', { name: /Confirmar reprovação/ }));
    expect(await screen.findByText(/mín. 10 caracteres/)).toBeInTheDocument();
    expect(mockReject).not.toHaveBeenCalled();

    await userEvent.type(
      screen.getByLabelText('Justificativa da reprovação'),
      'Renda não comprovada',
    );
    await userEvent.click(screen.getByRole('button', { name: /Confirmar reprovação/ }));

    await waitFor(() =>
      expect(mockReject).toHaveBeenCalledWith('fake-db', 'loan-1', 'Renda não comprovada', analyst),
    );
    expect(mockToastSuccess).toHaveBeenCalledWith('Proposta de Maria da Silva reprovada');
    expect(onDone).toHaveBeenCalled();
  });

  it('trata falha na reprovação e permite voltar', async () => {
    mockReject.mockRejectedValue(new Error('offline'));
    renderDialog();
    await userEvent.click(await screen.findByRole('button', { name: /Reprovar proposta/ }));
    await userEvent.type(
      screen.getByLabelText('Justificativa da reprovação'),
      'Renda não comprovada',
    );
    await userEvent.click(screen.getByRole('button', { name: /Confirmar reprovação/ }));
    await waitFor(() =>
      expect(mockToastError).toHaveBeenCalledWith('Não foi possível reprovar', {
        description: 'Erro inesperado. Tente novamente.',
      }),
    );

    await userEvent.click(screen.getByRole('button', { name: 'Voltar' }));
    expect(screen.getByRole('button', { name: /Aprovar e liberar/ })).toBeInTheDocument();
  });
});
