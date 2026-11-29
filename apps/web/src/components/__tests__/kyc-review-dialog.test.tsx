import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { UserAccount } from '@nexpay/shared';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { KycReviewDialog } from '@/components/kyc/kyc-review-dialog';
import { Dialog } from '@/components/ui/dialog';
import { DomainError } from '@/lib/errors';
import { analyst, kycDocumentUrl, pendingAccount, STORAGE_BUCKET } from '@/test/fixtures';

const mockApproveKyc = jest.fn<(...args: unknown[]) => Promise<void>>();
const mockRejectKyc = jest.fn<(...args: unknown[]) => Promise<void>>();
const mockEnv = { useEmulators: false };
const mockToastSuccess = jest.fn();
const mockToastError = jest.fn();

jest.mock('@/lib/firestore/kyc', () => ({
  approveKyc: (...args: unknown[]) => mockApproveKyc(...args),
  rejectKyc: (...args: unknown[]) => mockRejectKyc(...args),
}));
jest.mock('@/lib/firebase', () => ({ getFirebase: () => ({ db: 'fake-db' }) }));
jest.mock('@/lib/env', () => ({
  readClientEnv: () => ({
    ok: true,
    env: { firebase: { storageBucket: STORAGE_BUCKET }, useEmulators: mockEnv.useEmulators },
  }),
}));
jest.mock('@/components/providers/auth-provider', () => ({ useAnalyst: () => analyst }));
jest.mock('sonner', () => ({
  toast: {
    success: (...args: unknown[]) => mockToastSuccess(...args),
    error: (...args: unknown[]) => mockToastError(...args),
  },
}));

const onDone = jest.fn();

function renderDialog(account: UserAccount = pendingAccount) {
  return render(
    <Dialog open>
      <KycReviewDialog account={account} onDone={onDone} />
    </Dialog>,
  );
}

beforeEach(() => {
  mockApproveKyc.mockReset().mockResolvedValue();
  mockRejectKyc.mockReset().mockResolvedValue();
  mockToastSuccess.mockReset();
  mockToastError.mockReset();
  onDone.mockReset();
  mockEnv.useEmulators = false;
});

describe('KycReviewDialog', () => {
  it('exibe os dados cadastrais e o documento enviado', () => {
    renderDialog();
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('Maria da Silva');
    expect(dialog).toHaveTextContent('529.982.247-25');
    expect(dialog).toHaveTextContent('R$ 3.000,00');
    expect(dialog).toHaveTextContent('01310-100');
    expect(dialog).toHaveTextContent('Avenida Paulista, 1000 — Bela Vista');
    expect(
      screen.getByAltText('Documento de identificação enviado pelo cliente'),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Abrir em nova aba/ })).toHaveAttribute(
      'rel',
      'noopener noreferrer',
    );
  });

  it('exibe PDF em iframe', () => {
    renderDialog({ ...pendingAccount, kycDocumentUrl: kycDocumentUrl('user-123', 'rg.PDF') });
    expect(screen.getByTitle('Documento de identificação')).toHaveAttribute(
      'referrerpolicy',
      'no-referrer',
    );
  });

  it.each([
    [
      'domínio externo',
      'https://evil.example.com/v0/b/demo-nexpay.appspot.com/o/kyc%2Fuser-123%2Fa.jpg?alt=media',
    ],
    ['outro bucket', kycDocumentUrl().replace('demo-nexpay.appspot.com', 'outro.appspot.com')],
    ['pasta de outro cliente', kycDocumentUrl('user-999')],
    [
      'emulador fora do modo emulador',
      kycDocumentUrl('user-123', 'a.jpg', 'http://127.0.0.1:9199'),
    ],
  ])('não exibe documento com endereço não confiável (%s) e bloqueia a aprovação', (_, url) => {
    renderDialog({ ...pendingAccount, kycDocumentUrl: url });
    expect(
      screen.getByText('Endereço do documento não reconhecido — arquivo não exibido'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Abrir em nova aba/ })).not.toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('não está no armazenamento da NexPay');
    expect(screen.getByRole('button', { name: /Aprovar e creditar/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Reprovar' })).toBeEnabled();
  });

  it('aceita o Storage Emulator quando os emuladores estão ativos', () => {
    mockEnv.useEmulators = true;
    renderDialog({
      ...pendingAccount,
      kycDocumentUrl: kycDocumentUrl('user-123', 'a.jpg', 'http://127.0.0.1:9199'),
    });
    expect(
      screen.getByAltText('Documento de identificação enviado pelo cliente'),
    ).toBeInTheDocument();
  });

  it('aprova, credita o bônus e fecha', async () => {
    renderDialog();
    await userEvent.click(screen.getByRole('button', { name: /Aprovar e creditar R\$ 100,00/ }));

    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(mockApproveKyc).toHaveBeenCalledWith('fake-db', 'user-123', analyst);
    expect(mockToastSuccess).toHaveBeenCalledWith('Conta de Maria da Silva aprovada', {
      description: 'Bônus de R$ 100,00 creditado.',
    });
  });

  it('mantém o dialog aberto e informa o erro se a aprovação falhar', async () => {
    mockApproveKyc.mockRejectedValue(new DomainError('Esta conta já foi analisada.'));
    renderDialog();
    const approve = screen.getByRole('button', { name: /Aprovar e creditar/ });
    await userEvent.click(approve);

    await waitFor(() =>
      expect(mockToastError).toHaveBeenCalledWith('Não foi possível aprovar', {
        description: 'Esta conta já foi analisada.',
      }),
    );
    expect(onDone).not.toHaveBeenCalled();
    expect(approve).toBeEnabled();
  });

  it('bloqueia aprovação sem documento, mas permite reprovar', () => {
    renderDialog({ ...pendingAccount, kycDocumentUrl: undefined });
    expect(screen.getByText('Documento ainda não enviado')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Aprovação indisponível');
    expect(screen.getByRole('button', { name: /Aprovar e creditar/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Reprovar' })).toBeEnabled();
  });

  it('exige motivo com no mínimo 10 caracteres para reprovar', async () => {
    renderDialog();
    await userEvent.click(screen.getByRole('button', { name: 'Reprovar' }));
    const reason = screen.getByLabelText('Motivo da reprovação');
    await userEvent.type(reason, 'ruim');
    await userEvent.click(screen.getByRole('button', { name: /Confirmar reprovação/ }));

    expect(
      await screen.findByText('Descreva o motivo da reprovação (mín. 10 caracteres)'),
    ).toBeInTheDocument();
    expect(mockRejectKyc).not.toHaveBeenCalled();

    await userEvent.clear(reason);
    await userEvent.type(reason, '  Documento ilegível  ');
    await userEvent.click(screen.getByRole('button', { name: /Confirmar reprovação/ }));

    await waitFor(() =>
      expect(mockRejectKyc).toHaveBeenCalledWith(
        'fake-db',
        'user-123',
        'Documento ilegível',
        analyst,
      ),
    );
    expect(mockToastSuccess).toHaveBeenCalledWith('Conta de Maria da Silva reprovada');
    expect(onDone).toHaveBeenCalled();
  });

  it('volta da reprovação para a revisão e trata falha ao reprovar', async () => {
    mockRejectKyc.mockRejectedValue(new Error('offline'));
    renderDialog();
    await userEvent.click(screen.getByRole('button', { name: 'Reprovar' }));
    await userEvent.type(screen.getByLabelText('Motivo da reprovação'), 'Dados divergentes do CPF');
    await userEvent.click(screen.getByRole('button', { name: /Confirmar reprovação/ }));

    await waitFor(() =>
      expect(mockToastError).toHaveBeenCalledWith('Não foi possível reprovar', {
        description: 'Erro inesperado. Tente novamente.',
      }),
    );
    expect(onDone).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'Voltar' }));
    expect(screen.queryByLabelText('Motivo da reprovação')).not.toBeInTheDocument();
  });
});
