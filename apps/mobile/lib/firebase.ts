import AsyncStorage from '@react-native-async-storage/async-storage';
import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  connectAuthEmulator,
  getAuth,
  getReactNativePersistence,
  initializeAuth,
  type Auth,
} from 'firebase/auth';
import {
  connectFirestoreEmulator,
  getFirestore,
  initializeFirestore,
  type Firestore,
} from 'firebase/firestore';
import { connectStorageEmulator, getStorage, type FirebaseStorage } from 'firebase/storage';

import { requireClientEnv } from './env';

export interface FirebaseServices {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
  storage: FirebaseStorage;
}

declare global {
  var __nexpayFirebase: FirebaseServices | undefined;
}

/**
 * Inicialização preguiçosa e memoizada (sobrevive ao Fast Refresh): os emuladores
 * só podem ser conectados uma vez por instância.
 */
export function getFirebase(): FirebaseServices {
  if (globalThis.__nexpayFirebase) return globalThis.__nexpayFirebase;

  const env = requireClientEnv();
  const isFirstInit = getApps().length === 0;
  const app = isFirstInit ? initializeApp(env.firebase) : getApp();

  // Sessão persistida no AsyncStorage: o cliente continua logado ao reabrir o app.
  const auth = isFirstInit
    ? initializeAuth(app, { persistence: getReactNativePersistence(AsyncStorage) })
    : getAuth(app);
  const db = isFirstInit
    ? initializeFirestore(app, { ignoreUndefinedProperties: true })
    : getFirestore(app);
  const storage = getStorage(app);

  if (env.useEmulators && isFirstInit) {
    const host = env.emulatorHost;
    connectAuthEmulator(auth, `http://${host}:9099`, { disableWarnings: true });
    connectFirestoreEmulator(db, host, 8080);
    connectStorageEmulator(storage, host, 9199);
  }

  globalThis.__nexpayFirebase = { app, auth, db, storage };
  return globalThis.__nexpayFirebase;
}
