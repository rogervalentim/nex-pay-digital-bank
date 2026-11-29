import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import type * as EnvModuleNamespace from '@/lib/env';
import type * as FirebaseModuleNamespace from '@/lib/firebase';

type EnvModule = typeof EnvModuleNamespace;
type FirebaseModule = typeof FirebaseModuleNamespace;

const FULL_ENV = {
  EXPO_PUBLIC_FIREBASE_API_KEY: 'key',
  EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN: 'demo.firebaseapp.com',
  EXPO_PUBLIC_FIREBASE_PROJECT_ID: 'demo-nexpay',
  EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET: 'demo.appspot.com',
  EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: '123',
  EXPO_PUBLIC_FIREBASE_APP_ID: '1:123:web:abc',
};

const mockFirebase = {
  apps: [] as unknown[],
  initializeApp: jest.fn((config: unknown) => {
    const app = { config };
    mockFirebase.apps.push(app);
    return app;
  }),
  initializeAuth: jest.fn<(...args: unknown[]) => unknown>(() => ({ kind: 'auth' })),
  getAuth: jest.fn(() => ({ kind: 'auth-existing' })),
  initializeFirestore: jest.fn<(...args: unknown[]) => unknown>(() => ({ kind: 'db' })),
  getFirestore: jest.fn(() => ({ kind: 'db-existing' })),
  getStorage: jest.fn(() => ({ kind: 'storage' })),
  connectAuthEmulator: jest.fn<(...args: unknown[]) => unknown>(),
  connectFirestoreEmulator: jest.fn<(...args: unknown[]) => unknown>(),
  connectStorageEmulator: jest.fn<(...args: unknown[]) => unknown>(),
  getReactNativePersistence: jest.fn<(...args: unknown[]) => unknown>(() => 'rn-persistence'),
};

jest.mock('firebase/app', () => ({
  getApps: () => mockFirebase.apps,
  getApp: () => mockFirebase.apps[0],
  initializeApp: (config: unknown) => mockFirebase.initializeApp(config),
}));
jest.mock('firebase/auth', () => ({
  initializeAuth: (...args: unknown[]) => mockFirebase.initializeAuth(...args),
  getAuth: () => mockFirebase.getAuth(),
  connectAuthEmulator: (...args: unknown[]) => mockFirebase.connectAuthEmulator(...args),
  getReactNativePersistence: (...args: unknown[]) =>
    mockFirebase.getReactNativePersistence(...args),
}));
jest.mock('firebase/firestore', () => ({
  initializeFirestore: (...args: unknown[]) => mockFirebase.initializeFirestore(...args),
  getFirestore: () => mockFirebase.getFirestore(),
  connectFirestoreEmulator: (...args: unknown[]) => mockFirebase.connectFirestoreEmulator(...args),
}));
jest.mock('firebase/storage', () => ({
  getStorage: () => mockFirebase.getStorage(),
  connectStorageEmulator: (...args: unknown[]) => mockFirebase.connectStorageEmulator(...args),
}));

const originalEnv = process.env;

function load<T>(path: string, vars: Record<string, string | undefined>): T {
  process.env = { ...originalEnv, ...vars };
  let mod: T | undefined;
  jest.isolateModules(() => {
    mod = jest.requireActual<T>(path);
  });
  if (!mod) throw new Error('módulo não carregado');
  return mod;
}

beforeEach(() => {
  for (const key of Object.keys(process.env)) {
    if (key.startsWith('EXPO_PUBLIC_')) delete process.env[key];
  }
  mockFirebase.apps = [];
  globalThis.__nexpayFirebase = undefined;
  jest.clearAllMocks();
});

afterEach(() => {
  process.env = originalEnv;
});

describe('readClientEnv', () => {
  it('lê a configuração com valores padrão', () => {
    const { readClientEnv } = load<EnvModule>('@/lib/env', FULL_ENV);
    expect(readClientEnv()).toEqual({
      ok: true,
      env: {
        firebase: {
          apiKey: 'key',
          authDomain: 'demo.firebaseapp.com',
          projectId: 'demo-nexpay',
          storageBucket: 'demo.appspot.com',
          messagingSenderId: '123',
          appId: '1:123:web:abc',
        },
        useEmulators: false,
        emulatorHost: '127.0.0.1',
      },
    });
  });

  it('lê flags de emulador e memoiza o resultado', () => {
    const env = load<EnvModule>('@/lib/env', {
      ...FULL_ENV,
      EXPO_PUBLIC_USE_FIREBASE_EMULATORS: 'true',
      EXPO_PUBLIC_FIREBASE_EMULATOR_HOST: '10.0.2.2',
    });
    const first = env.readClientEnv();
    expect(first.ok && first.env.emulatorHost).toBe('10.0.2.2');
    expect(first.ok && first.env.useEmulators).toBe(true);
    expect(env.readClientEnv()).toBe(first);
  });

  it('lista as variáveis ausentes e falha no requireClientEnv', () => {
    const env = load<EnvModule>('@/lib/env', {
      ...FULL_ENV,
      EXPO_PUBLIC_FIREBASE_API_KEY: undefined,
      EXPO_PUBLIC_FIREBASE_APP_ID: '',
    });
    expect(env.readClientEnv()).toEqual({
      ok: false,
      missing: ['EXPO_PUBLIC_FIREBASE_API_KEY', 'EXPO_PUBLIC_FIREBASE_APP_ID'],
    });
    expect(() => env.requireClientEnv()).toThrow('EXPO_PUBLIC_FIREBASE_API_KEY');
  });
});

describe('getFirebase', () => {
  it('inicializa com persistência React Native e memoiza', () => {
    const { getFirebase } = load<FirebaseModule>('@/lib/firebase', FULL_ENV);
    const first = getFirebase();

    expect(mockFirebase.initializeApp).toHaveBeenCalledWith(
      expect.objectContaining({ projectId: 'demo-nexpay' }),
    );
    expect(mockFirebase.initializeAuth).toHaveBeenCalledWith(expect.anything(), {
      persistence: 'rn-persistence',
    });
    expect(mockFirebase.initializeFirestore).toHaveBeenCalledWith(expect.anything(), {
      ignoreUndefinedProperties: true,
    });
    expect(mockFirebase.connectAuthEmulator).not.toHaveBeenCalled();
    expect(getFirebase()).toBe(first);
    expect(mockFirebase.initializeApp).toHaveBeenCalledTimes(1);
  });

  it('conecta os emuladores no host configurado', () => {
    const { getFirebase } = load<FirebaseModule>('@/lib/firebase', {
      ...FULL_ENV,
      EXPO_PUBLIC_USE_FIREBASE_EMULATORS: 'true',
      EXPO_PUBLIC_FIREBASE_EMULATOR_HOST: '10.0.2.2',
    });
    getFirebase();
    expect(mockFirebase.connectAuthEmulator).toHaveBeenCalledWith(
      expect.anything(),
      'http://10.0.2.2:9099',
      { disableWarnings: true },
    );
    expect(mockFirebase.connectFirestoreEmulator).toHaveBeenCalledWith(
      expect.anything(),
      '10.0.2.2',
      8080,
    );
    expect(mockFirebase.connectStorageEmulator).toHaveBeenCalledWith(
      expect.anything(),
      '10.0.2.2',
      9199,
    );
  });

  it('reaproveita o app já inicializado (Fast Refresh) sem reconectar emuladores', () => {
    mockFirebase.apps = [{ existing: true }];
    const { getFirebase } = load<FirebaseModule>('@/lib/firebase', {
      ...FULL_ENV,
      EXPO_PUBLIC_USE_FIREBASE_EMULATORS: 'true',
    });
    expect(getFirebase()).toMatchObject({
      auth: { kind: 'auth-existing' },
      db: { kind: 'db-existing' },
    });
    expect(mockFirebase.initializeApp).not.toHaveBeenCalled();
    expect(mockFirebase.connectFirestoreEmulator).not.toHaveBeenCalled();
  });
});
