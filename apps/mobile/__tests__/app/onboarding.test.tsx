import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { UserAccount } from '@nexpay/shared';
import { render, screen, userEvent, waitFor } from '@testing-library/react-native';
import type * as AccountServices from '@/services/accounts';

import KycDocumentScreen from '@/app/(onboarding)/documento';
import OnboardingStatusScreen from '@/app/(onboarding)/index';
import type { KycFile } from '@/services/accounts';
import { approvedAccount, pendingAccount } from '@/test/fixtures';

type PickerResult = { canceled: boolean; assets: Record<string, unknown>[] };

const mockRouter = { push: jest.fn(), back: jest.fn() };
const mockState: { account: UserAccount } = { account: pendingAccount };
const mockSignOut = jest.fn<() => Promise<void>>();
const mockUpload =
  jest.fn<
    (
      services: unknown,
      env: unknown,
      uid: string,
      file: KycFile,
      onProgress?: (n: number) => void,
    ) => Promise<void>
  >();
const mockPicker = {
  cameraPermission: jest.fn<() => Promise<{ granted: boolean }>>(),
  camera: jest.fn<() => Promise<PickerResult>>(),
  library: jest.fn<() => Promise<PickerResult>>(),
  document: jest.fn<() => Promise<PickerResult>>(),
};

jest.mock('expo-router', () => ({ useRouter: () => mockRouter }));
jest.mock('@/components/providers/session-provider', () => ({
  useAccount: () => mockState.account,
  useSession: () => ({ signOut: mockSignOut }),
}));
jest.mock('@/lib/firebase', () => ({ getFirebase: () => ({ db: 'db', storage: 'storage' }) }));
jest.mock('@/lib/env', () => ({ requireClientEnv: () => ({ env: 'test' }) }));
jest.mock('@/services/accounts', () => ({
  ...jest.requireActual<typeof AccountServices>('@/services/accounts'),
  uploadKycDocument: (
    services: unknown,
    env: unknown,
    uid: string,
    file: KycFile,
    onProgress?: (n: number) => void,
  ) => mockUpload(services, env, uid, file, onProgress),
}));
jest.mock('expo-image-picker', () => ({
  requestCameraPermissionsAsync: () => mockPicker.cameraPermission(),
  launchCameraAsync: () => mockPicker.camera(),
  launchImageLibraryAsync: () => mockPicker.library(),
}));
jest.mock('expo-document-picker', () => ({ getDocumentAsync: () => mockPicker.document() }));

const photo: PickerResult = {
  canceled: false,
  assets: [{ uri: 'file:///rg.jpg', mimeType: 'image/jpeg', fileSize: 2_000, fileName: 'rg.jpg' }],
};

beforeEach(() => {
  jest.clearAllMocks();
  mockState.account = pendingAccount;
  mockSignOut.mockResolvedValue();
  mockUpload.mockResolvedValue();
  mockPicker.cameraPermission.mockResolvedValue({ granted: true });
  mockPicker.camera.mockResolvedValue(photo);
  mockPicker.library.mockResolvedValue(photo);
  mockPicker.document.mockResolvedValue({
    canceled: false,
    assets: [{ uri: 'file:///cnh.pdf', mimeType: 'application/pdf', size: 5_000, name: 'cnh.pdf' }],
  });
});

describe('OnboardingStatusScreen', () => {
  it('pede o documento quando ainda não foi enviado', async () => {
    await render(<OnboardingStatusScreen />);
    expect(screen.getByText('Olá, Maria')).toBeOnTheScreen();
    expect(screen.getByText('Falta só o documento')).toBeOnTheScreen();
    expect(screen.getByText('Aguardando envio')).toBeOnTheScreen();
    expect(screen.getByText('Com bônus de boas-vindas de R$ 100,00')).toBeOnTheScreen();

    await userEvent.setup().press(screen.getByRole('button', { name: 'Enviar documento' }));
    expect(mockRouter.push).toHaveBeenCalledWith('/documento');
  });

  it('acompanha a análise depois do envio', async () => {
    mockState.account = { ...pendingAccount, kycDocumentUrl: approvedAccount.kycDocumentUrl };
    await render(<OnboardingStatusScreen />);
    expect(screen.getByText('Documento em análise')).toBeOnTheScreen();
    expect(screen.getByText('Em andamento')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Enviar documento' })).not.toBeOnTheScreen();
  });

  it('mostra o motivo da reprovação e permite sair', async () => {
    mockState.account = {
      ...pendingAccount,
      accountStatus: 'REJECTED',
      kycDocumentUrl: approvedAccount.kycDocumentUrl,
      rejectionReason: 'Documento ilegível',
    };
    await render(<OnboardingStatusScreen />);
    expect(screen.getByText('Não foi possível aprovar sua conta')).toBeOnTheScreen();
    expect(screen.getByText('Documento ilegível')).toBeOnTheScreen();
    expect(screen.getByText('Reprovada')).toBeOnTheScreen();

    await userEvent.setup().press(screen.getByRole('button', { name: 'Sair' }));
    expect(mockSignOut).toHaveBeenCalled();
  });

  it('usa mensagem padrão quando a reprovação não tem motivo', async () => {
    mockState.account = { ...pendingAccount, accountStatus: 'REJECTED' };
    await render(<OnboardingStatusScreen />);
    expect(screen.getByText(/Entre em contato com o atendimento/)).toBeOnTheScreen();
  });
});

describe('KycDocumentScreen', () => {
  it('fotografa, envia com progresso e volta', async () => {
    let finish: () => void = () => undefined;
    mockUpload.mockImplementation((_s, _e, _uid, _file, onProgress) => {
      onProgress?.(0.42);
      return new Promise<void>((resolve) => {
        finish = resolve;
      });
    });
    const user = userEvent.setup();
    await render(<KycDocumentScreen />);
    expect(screen.getByRole('button', { name: 'Enviar para análise' })).toBeDisabled();

    await user.press(screen.getByRole('button', { name: 'Tirar foto' }));
    expect(await screen.findByLabelText('Pré-visualização do documento')).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Enviar para análise' }));

    expect(await screen.findByRole('button', { name: 'Enviando… 42%' })).toBeBusy();
    expect(mockUpload).toHaveBeenCalledWith(
      { db: 'db', storage: 'storage' },
      { env: 'test' },
      'user-123',
      expect.objectContaining({ uri: 'file:///rg.jpg', mimeType: 'image/jpeg', size: 2_000 }),
      expect.any(Function),
    );
    finish();
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
  });

  it('aceita PDF e permite trocar o arquivo', async () => {
    const user = userEvent.setup();
    await render(<KycDocumentScreen />);
    await user.press(screen.getByRole('button', { name: 'Enviar PDF' }));
    expect(await screen.findByText('cnh.pdf')).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Trocar arquivo' }));
    expect(screen.getByRole('button', { name: 'Escolher da galeria' })).toBeOnTheScreen();
  });

  it('usa a galeria e ignora seleção cancelada', async () => {
    mockPicker.library.mockResolvedValueOnce({ canceled: true, assets: [] });
    const user = userEvent.setup();
    await render(<KycDocumentScreen />);
    await user.press(screen.getByRole('button', { name: 'Escolher da galeria' }));
    expect(screen.queryByLabelText('Pré-visualização do documento')).not.toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Escolher da galeria' }));
    expect(await screen.findByLabelText('Pré-visualização do documento')).toBeOnTheScreen();
  });

  it('explica quando a câmera não é permitida', async () => {
    mockPicker.cameraPermission.mockResolvedValue({ granted: false });
    await render(<KycDocumentScreen />);
    await userEvent.setup().press(screen.getByRole('button', { name: 'Tirar foto' }));
    expect(await screen.findByText(/Permita o acesso à câmera/)).toBeOnTheScreen();
    expect(mockPicker.camera).not.toHaveBeenCalled();
  });

  it('recusa arquivo grande demais antes do envio', async () => {
    mockPicker.library.mockResolvedValue({
      canceled: false,
      assets: [{ uri: 'file:///big.png', mimeType: 'image/png', fileSize: 11 * 1024 * 1024 }],
    });
    await render(<KycDocumentScreen />);
    await userEvent.setup().press(screen.getByRole('button', { name: 'Escolher da galeria' }));
    expect(await screen.findByText('O arquivo deve ter no máximo 10 MB.')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Enviar para análise' })).toBeDisabled();
  });

  it('mostra a falha do envio e permite tentar de novo', async () => {
    mockUpload.mockRejectedValueOnce({ code: 'storage/retry-limit-exceeded' });
    const user = userEvent.setup();
    await render(<KycDocumentScreen />);
    await user.press(screen.getByRole('button', { name: 'Tirar foto' }));
    await user.press(await screen.findByRole('button', { name: 'Enviar para análise' }));
    expect(
      await screen.findByText('A conexão caiu durante o envio. Tente novamente.'),
    ).toBeOnTheScreen();
    expect(mockRouter.back).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Enviar para análise' })).toBeEnabled();
  });
});
