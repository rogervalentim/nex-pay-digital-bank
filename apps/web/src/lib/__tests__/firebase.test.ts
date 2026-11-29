import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import type * as FirebaseModuleNamespace from '@/lib/firebase';

type EnvResult =
  | { ok: true; env: { firebase: Record<string, string>; useEmulators: boolean } }
  | { ok: false; missing: string[] };

let envResult: EnvResult;
let existingApps: unknown[];
const calls: string[] = [];

jest.mock('@/lib/env', () => ({ readClientEnv: () => envResult }));
jest.mock('firebase/app', () => ({
  getApps: () => existingApps,
  getApp: () => {
    calls.push('getApp');
    return 'existing-app';
  },
  initializeApp: (config: unknown) => {
    calls.push(`initializeApp:${JSON.stringify(config)}`);
    return 'new-app';
  },
}));
jest.mock('firebase/auth', () => ({
  getAuth: (app: string) => `auth(${app})`,
  connectAuthEmulator: (_auth: unknown, url: string) => calls.push(`authEmulator:${url}`),
}));
jest.mock('firebase/firestore', () => ({
  initializeFirestore: (app: string, settings: unknown) => {
    calls.push(`initializeFirestore:${JSON.stringify(settings)}`);
    return `db(${app})`;
  },
  getFirestore: (app: string) => `db(${app})`,
  connectFirestoreEmulator: (_db: unknown, host: string, port: number) =>
    calls.push(`firestoreEmulator:${host}:${port}`),
}));

const FIREBASE_CONFIG = { apiKey: 'k', projectId: 'demo-nexpay' };

type FirebaseModule = typeof FirebaseModuleNamespace;

function loadFirebase(): FirebaseModule {
  let mod: FirebaseModule | undefined;
  jest.isolateModules(() => {
    mod = jest.requireActual<FirebaseModule>('@/lib/firebase');
  });
  if (!mod) throw new Error('módulo não carregado');
  return mod;
}

beforeEach(() => {
  delete (globalThis as { __nexpayFirebase?: unknown }).__nexpayFirebase;
  envResult = { ok: true, env: { firebase: FIREBASE_CONFIG, useEmulators: false } };
  existingApps = [];
  calls.length = 0;
});

describe('getFirebase', () => {
  it('inicializa app, auth e Firestore ignorando campos undefined', () => {
    expect(loadFirebase().getFirebase()).toEqual({
      app: 'new-app',
      auth: 'auth(new-app)',
      db: 'db(new-app)',
    });
    expect(calls).toEqual([
      `initializeApp:${JSON.stringify(FIREBASE_CONFIG)}`,
      'initializeFirestore:{"ignoreUndefinedProperties":true}',
    ]);
  });

  it('conecta os emuladores apenas quando habilitados', () => {
    envResult = { ok: true, env: { firebase: FIREBASE_CONFIG, useEmulators: true } };
    loadFirebase().getFirebase();
    expect(calls).toContain('authEmulator:http://127.0.0.1:9099');
    expect(calls).toContain('firestoreEmulator:127.0.0.1:8080');
  });

  it('memoiza o cliente em globalThis (sobrevive ao hot reload)', () => {
    const first = loadFirebase().getFirebase();
    const second = loadFirebase().getFirebase();
    expect(second).toBe(first);
    expect(calls.filter((c) => c.startsWith('initializeApp'))).toHaveLength(1);
  });

  it('reaproveita app existente sem reconectar emuladores', () => {
    existingApps = ['existing-app'];
    envResult = { ok: true, env: { firebase: FIREBASE_CONFIG, useEmulators: true } };
    expect(loadFirebase().getFirebase().db).toBe('db(existing-app)');
    expect(calls).toEqual(['getApp']);
  });

  it('falha com a lista de variáveis ausentes', () => {
    envResult = { ok: false, missing: ['NEXT_PUBLIC_FIREBASE_API_KEY'] };
    expect(() => loadFirebase().getFirebase()).toThrow(
      'Configuração do Firebase ausente: NEXT_PUBLIC_FIREBASE_API_KEY',
    );
  });
});
