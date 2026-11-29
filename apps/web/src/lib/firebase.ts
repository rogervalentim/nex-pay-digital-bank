import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, type Auth } from 'firebase/auth';
import {
  connectFirestoreEmulator,
  getFirestore,
  initializeFirestore,
  type Firestore,
} from 'firebase/firestore';

import { readClientEnv } from './env';

export interface FirebaseClient {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
}

/** Sobrevive ao hot reload: emuladores só podem ser conectados uma vez por instância. */
const globalForFirebase = globalThis as typeof globalThis & {
  __nexpayFirebase?: FirebaseClient;
};

/**
 * Inicialização preguiçosa (somente no navegador). Lança erro se a configuração
 * estiver ausente — o AuthProvider valida isso antes de qualquer chamada.
 */
export function getFirebase(): FirebaseClient {
  if (globalForFirebase.__nexpayFirebase) return globalForFirebase.__nexpayFirebase;

  const config = readClientEnv();
  if (!config.ok) {
    throw new Error(`Configuração do Firebase ausente: ${config.missing.join(', ')}`);
  }
  const { env } = config;

  const isFirstInit = getApps().length === 0;
  const app = isFirstInit ? initializeApp(env.firebase) : getApp();
  const auth = getAuth(app);
  // `ignoreUndefinedProperties` evita falhas ao gravar campos opcionais ausentes.
  const db = isFirstInit
    ? initializeFirestore(app, { ignoreUndefinedProperties: true })
    : getFirestore(app);

  if (env.useEmulators && isFirstInit) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectFirestoreEmulator(db, '127.0.0.1', 8080);
  }

  globalForFirebase.__nexpayFirebase = { app, auth, db };
  return globalForFirebase.__nexpayFirebase;
}
