import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { ConsignadoProposalFormData, ConsignadoRequest } from '@nexpay/shared';
import { render, screen, userEvent, waitFor, within } from '@testing-library/react-native';
import type * as ConsignadoServices from '@/services/consignado';
import type * as Fixtures from '@/test/fixtures';

import ConsignadoScreen from '@/app/(app)/consignado';
import type { LiveQueryState } from '@/hooks/use-live-query';
import { DomainError } from '@/lib/errors';
import { approvedAccount, proposal } from '@/test/fixtures';

const mockLive = {
  state: { status: 'ready', data: [], error: null } as LiveQueryState<ConsignadoRequest>,
};
const mockSubmit =
  jest.fn<
    (
      db: unknown,
      account: unknown,
      form: ConsignadoProposalFormData,
      proposals: unknown,
    ) => Promise<ConsignadoRequest>
  >();

jest.mock('@/components/providers/session-provider', () => ({
  useAccount: () => jest.requireActual<typeof Fixtures>('@/test/fixtures').approvedAccount,
}));
jest.mock('@/lib/firebase', () => ({ getFirebase: () => ({ db: 'db' }) }));
jest.mock('@/hooks/use-live-query', () => ({ useLiveQuery: () => mockLive.state }));
jest.mock('@/services/consignado', () => ({
  ...jest.requireActual<typeof ConsignadoServices>('@/services/consignado'),
  submitProposal: (
    db: unknown,
    account: unknown,
    form: ConsignadoProposalFormData,
    proposals: unknown,
  ) => mockSubmit(db, account, form, proposals),
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockLive.state = { status: 'ready', data: [], error: null };
  mockSubmit.mockResolvedValue(proposal());
});

describe('ConsignadoScreen', () => {
  it('simula com o motor compartilhado (R$ 10.000 em 24x)', async () => {
    await render(<ConsignadoScreen />);
    expect(
      screen.getByText('Taxa de 1,8% ao mês · parcela de até 35% da sua renda.'),
    ).toBeOnTheScreen();
    expect(screen.getByLabelText('Quanto você precisa?')).toHaveDisplayValue('R$ 10.000,00');
    expect(screen.getByText('R$ 516,81')).toBeOnTheScreen();
    expect(screen.getByText('R$ 1.050,00')).toBeOnTheScreen();
    expect(screen.getByText('A parcela usa 49% da sua margem.')).toBeOnTheScreen();
    expect(screen.getByLabelText('Uso da margem consignável')).toHaveAccessibilityValue({
      now: 49,
    });
  });

  async function askFor(user: ReturnType<typeof userEvent.setup>, digits: string) {
    const amount = screen.getByLabelText('Quanto você precisa?');
    await user.clear(amount);
    await user.type(amount, digits);
  }

  it('recalcula ao trocar valor e prazo e avisa quando passa da margem', async () => {
    const user = userEvent.setup();
    await render(<ConsignadoScreen />);
    const terms = screen.getByLabelText('Número de parcelas');

    await askFor(user, '1500000');
    expect(screen.getByLabelText('Quanto você precisa?')).toHaveDisplayValue('R$ 15.000,00');
    await user.press(within(terms).getByRole('radio', { name: '12x' }));
    expect(within(terms).getByRole('radio', { name: '12x' })).toBeSelected();
    expect(
      screen.getByText(/^Acima da margem\. Neste prazo, você pode contratar até/),
    ).toBeOnTheScreen();
    expect(screen.getByLabelText('Uso da margem consignável')).toHaveAccessibilityValue({
      now: 100,
    });
  });

  it('envia a proposta e confirma', async () => {
    const user = userEvent.setup();
    await render(<ConsignadoScreen />);
    await user.press(screen.getByRole('button', { name: 'Solicitar crédito' }));

    expect(
      await screen.findByText('Proposta enviada! Acompanhe a análise logo abaixo.'),
    ).toBeOnTheScreen();
    expect(mockSubmit).toHaveBeenCalledWith(
      'db',
      approvedAccount,
      { requestedAmount: 1_000_000, installments: 24 },
      [],
    );
  });

  it('valida a margem no formulário antes de enviar', async () => {
    const user = userEvent.setup();
    await render(<ConsignadoScreen />);
    await askFor(user, '1500000');
    await user.press(
      within(screen.getByLabelText('Número de parcelas')).getByRole('radio', { name: '12x' }),
    );
    await user.press(screen.getByRole('button', { name: 'Solicitar crédito' }));
    expect(await screen.findByText(/excede a margem disponível/)).toBeOnTheScreen();
    expect(mockSubmit).not.toHaveBeenCalled();
  });

  it('mostra a falha do envio', async () => {
    mockSubmit.mockRejectedValueOnce(
      new DomainError('Você já tem uma proposta em análise. Aguarde a decisão.'),
    );
    const user = userEvent.setup();
    await render(<ConsignadoScreen />);
    await user.press(screen.getByRole('button', { name: 'Solicitar crédito' }));
    expect(
      await screen.findByText('Você já tem uma proposta em análise. Aguarde a decisão.'),
    ).toBeOnTheScreen();
  });

  it('lista propostas e bloqueia nova solicitação com uma em análise', async () => {
    mockLive.state = {
      status: 'ready',
      error: null,
      data: [
        proposal({ id: 'p1', status: 'UNDER_REVIEW' }),
        proposal({ id: 'p2', status: 'REJECTED', reviewNotes: 'Renda não comprovada' }),
        proposal({
          id: 'p3',
          status: 'APPROVED',
          requestedAmount: 200_000,
          monthlyInstallmentAmount: 10_000,
        }),
      ],
    };
    await render(<ConsignadoScreen />);

    expect(screen.getByText('Você já tem uma proposta em análise')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Solicitar crédito' })).toBeDisabled();
    expect(screen.getByText('Em análise')).toBeOnTheScreen();
    expect(screen.getByText('Motivo: Renda não comprovada')).toBeOnTheScreen();
    expect(screen.getByText('Valor creditado na sua conta.')).toBeOnTheScreen();
    // Margem descontada pela parcela do consignado aprovado (R$ 1.050 − R$ 100).
    expect(screen.getByText('R$ 950,00')).toBeOnTheScreen();
    await waitFor(() => expect(screen.getAllByText('24x de R$ 516,81')).toHaveLength(2));
  });

  it('mostra carregamento, lista vazia e erro das propostas', async () => {
    mockLive.state = { status: 'loading', data: [], error: null };
    const { rerender } = await render(<ConsignadoScreen />);
    expect(screen.getByLabelText('Carregando propostas')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Solicitar crédito' })).toBeDisabled();

    mockLive.state = { status: 'ready', data: [], error: null };
    await rerender(<ConsignadoScreen />);
    expect(screen.getByText('Você ainda não solicitou crédito.')).toBeOnTheScreen();

    mockLive.state = { status: 'error', data: [], error: 'Sem permissão.' };
    await rerender(<ConsignadoScreen />);
    expect(screen.getByText('Não foi possível carregar suas propostas')).toBeOnTheScreen();
  });
});
