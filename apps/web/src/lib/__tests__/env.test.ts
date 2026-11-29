import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import type * as EnvModuleNamespace from '@/lib/env';

type EnvModule = typeof EnvModuleNamespace;

const FULL_ENV = {
  NEXT_PUBLIC_FIREBASE_API_KEY: 'key',
  NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: 'demo.firebaseapp.com',
  NEXT_PUBLIC_FIREBASE_PROJECT_ID: 'demo-nexpay',
  NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: 'demo.appspot.com',
  NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: '123',
  NEXT_PUBLIC_FIREBASE_APP_ID: '1:123:web:abc',
};

const originalEnv = process.env;

/** Carrega o módulo isolado (o resultado é memoizado por módulo). */
function loadEnv(vars: Record<string, string | undefined>): EnvModule {
  process.env = { ...originalEnv, ...vars };
  let mod: EnvModule | undefined;
  jest.isolateModules(() => {
    mod = jest.requireActual<EnvModule>('@/lib/env');
  });
  if (!mod) throw new Error('módulo não carregado');
  return mod;
}

describe('readClientEnv', () => {
  beforeEach(() => {
    for (const key of Object.keys(process.env)) {
      if (key.startsWith('NEXT_PUBLIC_')) delete process.env[key];
    }
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it('lê a configuração completa com valores padrão', () => {
    const result = loadEnv(FULL_ENV).readClientEnv();
    expect(result).toEqual({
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
        demoAccessEnabled: false,
      },
    });
  });

  it('interpreta as flags de emulador e acesso demo', () => {
    const result = loadEnv({
      ...FULL_ENV,
      NEXT_PUBLIC_USE_FIREBASE_EMULATORS: 'true',
      NEXT_PUBLIC_DEMO_ACCESS_ENABLED: 'true',
    }).readClientEnv();
    expect(result.ok && result.env.useEmulators).toBe(true);
    expect(result.ok && result.env.demoAccessEnabled).toBe(true);
  });

  it.each(['1', 'TRUE', 'yes', ''])('mantém o acesso demo desligado para %p', (value) => {
    const result = loadEnv({ ...FULL_ENV, NEXT_PUBLIC_DEMO_ACCESS_ENABLED: value }).readClientEnv();
    expect(result.ok && result.env.demoAccessEnabled).toBe(false);
  });

  it('lista as variáveis ausentes pelo nome', () => {
    const result = loadEnv({
      ...FULL_ENV,
      NEXT_PUBLIC_FIREBASE_API_KEY: undefined,
      NEXT_PUBLIC_FIREBASE_APP_ID: '',
    }).readClientEnv();
    expect(result).toEqual({
      ok: false,
      missing: ['NEXT_PUBLIC_FIREBASE_API_KEY', 'NEXT_PUBLIC_FIREBASE_APP_ID'],
    });
  });

  it('memoiza o resultado', () => {
    const mod = loadEnv(FULL_ENV);
    expect(mod.readClientEnv()).toBe(mod.readClientEnv());
  });
});
