import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { Auth } from 'firebase/auth';
import type { Firestore } from 'firebase/firestore';
import type { FirebaseStorage } from 'firebase/storage';

import type { ClientEnv } from '@/lib/env';
import {
  checkKycFile,
  createAccount,
  KYC_MAX_FILE_BYTES,
  uploadKycDocument,
  type SignUpData,
} from '@/services/accounts';
import { STORAGE_BUCKET } from '@/test/fixtures';

const mockSetDoc = jest.fn<(ref: { path: string }, data: unknown) => Promise<void>>();
const mockUpdateDoc = jest.fn<(ref: { path: string }, data: unknown) => Promise<void>>();
const mockCreateUser =
  jest.fn<(auth: unknown, email: string, password: string) => Promise<unknown>>();
const mockUpload = jest.fn<(ref: { path: string }, blob: unknown, meta: unknown) => unknown>();
const mockDownloadUrl = jest.fn<(ref: { path: string }) => Promise<string>>();

jest.mock('firebase/firestore', () => ({
  doc: (_db: unknown, col: string, id: string) => ({ path: `${col}/${id}` }),
  setDoc: (ref: { path: string }, data: unknown) => mockSetDoc(ref, data),
  updateDoc: (ref: { path: string }, data: unknown) => mockUpdateDoc(ref, data),
}));
jest.mock('firebase/auth', () => ({
  createUserWithEmailAndPassword: (auth: unknown, email: string, password: string) =>
    mockCreateUser(auth, email, password),
}));
jest.mock('firebase/storage', () => ({
  ref: (_storage: unknown, path: string) => ({ path }),
  uploadBytesResumable: (ref: { path: string }, blob: unknown, meta: unknown) =>
    mockUpload(ref, blob, meta),
  getDownloadURL: (ref: { path: string }) => mockDownloadUrl(ref),
}));

const FIXED_NOW = '2026-11-29T12:00:00.000Z';
const db = {} as Firestore;
const storage = {} as FirebaseStorage;

const signUp: SignUpData = {
  personal: {
    fullName: 'Maria da Silva',
    cpf: '52998224725',
    email: 'maria@example.com',
    phone: '11987654321',
    monthlyIncome: 300_000,
  },
  address: {
    cep: '01310100',
    street: 'Avenida Paulista',
    number: '1000',
    neighborhood: 'Bela Vista',
    city: 'São Paulo',
    state: 'SP',
  },
  password: 'senha1234',
};

const env = (overrides: Partial<ClientEnv> = {}): ClientEnv => ({
  firebase: {
    apiKey: 'k',
    authDomain: 'd',
    projectId: 'p',
    storageBucket: STORAGE_BUCKET,
    messagingSenderId: 'm',
    appId: 'a',
  },
  useEmulators: false,
  emulatorHost: '127.0.0.1',
  ...overrides,
});

const downloadUrl = (origin: string, path: string) =>
  `${origin}/v0/b/${STORAGE_BUCKET}/o/${encodeURIComponent(path)}?alt=media&token=abc-123`;

/** Simula o UploadTask: emite progresso e conclui (ou falha). */
function uploadTask(outcome: 'ok' | Error = 'ok') {
  return {
    on: (
      _event: string,
      progress: (s: { bytesTransferred: number; totalBytes: number }) => void,
      error: (e: Error) => void,
      complete: () => void,
    ) => {
      progress({ bytesTransferred: 50, totalBytes: 100 });
      if (outcome === 'ok') complete();
      else error(outcome);
    },
  };
}

let blobSize: number;

beforeEach(() => {
  jest.useFakeTimers({ now: new Date(FIXED_NOW), doNotFake: ['nextTick', 'setImmediate'] });
  jest.clearAllMocks();
  mockSetDoc.mockResolvedValue();
  mockUpdateDoc.mockResolvedValue();
  mockCreateUser.mockResolvedValue({ user: { uid: 'new-uid', email: 'maria@example.com' } });
  mockUpload.mockReturnValue(uploadTask());
  mockDownloadUrl.mockImplementation((ref) =>
    Promise.resolve(downloadUrl('https://firebasestorage.googleapis.com', ref.path)),
  );
  blobSize = 1_000;
  global.fetch = jest.fn<typeof fetch>(() =>
    Promise.resolve({ blob: () => Promise.resolve({ size: blobSize }) } as Response),
  );
});

afterEach(() => {
  jest.useRealTimers();
});

describe('createAccount', () => {
  it('cria login e documento pendente com saldo zerado', async () => {
    const auth = { currentUser: null } as unknown as Auth;
    await expect(createAccount(auth, db, signUp)).resolves.toBe('new-uid');

    expect(mockCreateUser).toHaveBeenCalledWith(auth, 'maria@example.com', 'senha1234');
    expect(mockSetDoc).toHaveBeenCalledWith(
      { path: 'users/new-uid' },
      {
        uid: 'new-uid',
        ...signUp.personal,
        address: signUp.address,
        accountStatus: 'PENDING_KYC',
        balance: 0,
        createdAt: FIXED_NOW,
        updatedAt: FIXED_NOW,
      },
    );
  });

  it('retoma o cadastro com o login existente, sem criar outro', async () => {
    const auth = { currentUser: { uid: 'u1', email: 'Maria@Example.com' } } as unknown as Auth;
    await expect(createAccount(auth, db, { ...signUp, password: undefined })).resolves.toBe('u1');
    expect(mockCreateUser).not.toHaveBeenCalled();
    expect(mockSetDoc).toHaveBeenCalledWith({ path: 'users/u1' }, expect.anything());
  });

  it('exige o mesmo e-mail do login ao retomar', async () => {
    const auth = { currentUser: { uid: 'u1', email: 'outra@example.com' } } as unknown as Auth;
    await expect(createAccount(auth, db, signUp)).rejects.toThrow(
      'Use o e-mail outra@example.com para concluir este cadastro.',
    );
    expect(mockSetDoc).not.toHaveBeenCalled();
  });

  it('exige senha para criar um login novo', async () => {
    const auth = { currentUser: null } as unknown as Auth;
    await expect(createAccount(auth, db, { ...signUp, password: undefined })).rejects.toThrow(
      'Informe uma senha',
    );
  });
});

describe('checkKycFile', () => {
  it.each(['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])('aceita %s', (mimeType) => {
    expect(checkKycFile({ mimeType, size: 1_000 })).toBeNull();
    expect(checkKycFile({ mimeType })).toBeNull();
  });

  it('recusa tipos não suportados e arquivos de 10 MB ou mais', () => {
    expect(checkKycFile({ mimeType: 'image/heic' })).toBe(
      'Envie uma foto (JPG, PNG ou WebP) ou um PDF.',
    );
    expect(checkKycFile({ mimeType: 'image/jpeg', size: KYC_MAX_FILE_BYTES })).toBe(
      'O arquivo deve ter no máximo 10 MB.',
    );
  });
});

describe('uploadKycDocument', () => {
  const file = { uri: 'file:///doc.jpg', mimeType: 'image/jpeg', size: 1_000 };

  it('envia para kyc/{uid}/ com nome novo e grava a URL validada', async () => {
    const progress = jest.fn();
    await uploadKycDocument({ db, storage }, env(), 'user-123', file, progress);

    const objectPath = `kyc/user-123/documento-${Date.parse(FIXED_NOW)}.jpg`;
    expect(mockUpload).toHaveBeenCalledWith(
      { path: objectPath },
      { size: 1_000 },
      {
        contentType: 'image/jpeg',
      },
    );
    expect(progress).toHaveBeenCalledWith(0.5);
    expect(mockUpdateDoc).toHaveBeenCalledWith(
      { path: 'users/user-123' },
      {
        kycDocumentUrl: downloadUrl('https://firebasestorage.googleapis.com', objectPath),
        updatedAt: FIXED_NOW,
      },
    );
  });

  it('usa a extensão do PDF', async () => {
    await uploadKycDocument({ db, storage }, env(), 'user-123', {
      uri: 'file:///cnh.pdf',
      mimeType: 'application/pdf',
    });
    expect(mockUpload.mock.calls[0]?.[0].path).toMatch(/\.pdf$/);
  });

  it('troca o host do emulador visto pelo aparelho pelo endereço local', async () => {
    mockDownloadUrl.mockImplementation((ref) =>
      Promise.resolve(downloadUrl('http://10.0.2.2:9199', ref.path)),
    );
    await uploadKycDocument(
      { db, storage },
      env({ useEmulators: true, emulatorHost: '10.0.2.2' }),
      'user-123',
      file,
    );
    const saved = mockUpdateDoc.mock.calls[0]?.[1] as { kycDocumentUrl: string };
    expect(saved.kycDocumentUrl.startsWith('http://127.0.0.1:9199/v0/b/')).toBe(true);
  });

  it('recusa arquivo inválido antes de ler ou enviar', async () => {
    await expect(
      uploadKycDocument({ db, storage }, env(), 'user-123', { ...file, mimeType: 'text/plain' }),
    ).rejects.toThrow('Envie uma foto');
    expect(global.fetch).not.toHaveBeenCalled();
    expect(mockUpload).not.toHaveBeenCalled();
  });

  it('confere o tamanho real do arquivo lido', async () => {
    blobSize = KYC_MAX_FILE_BYTES + 1;
    await expect(
      uploadKycDocument({ db, storage }, env(), 'user-123', { ...file, size: undefined }),
    ).rejects.toThrow('máximo 10 MB');
    expect(mockUpload).not.toHaveBeenCalled();
  });

  it('não grava a URL se o envio falhar', async () => {
    mockUpload.mockReturnValue(
      uploadTask(Object.assign(new Error('x'), { code: 'storage/unauthorized' })),
    );
    await expect(uploadKycDocument({ db, storage }, env(), 'user-123', file)).rejects.toMatchObject(
      {
        code: 'storage/unauthorized',
      },
    );
    expect(mockUpdateDoc).not.toHaveBeenCalled();
  });

  it('não grava URL fora do bucket do projeto', async () => {
    mockDownloadUrl.mockResolvedValue(
      'https://evil.example.com/v0/b/x/o/kyc%2Fuser-123%2Fa.jpg?alt=media',
    );
    await expect(uploadKycDocument({ db, storage }, env(), 'user-123', file)).rejects.toThrow(
      'não foi reconhecido',
    );
    expect(mockUpdateDoc).not.toHaveBeenCalled();
  });
});
