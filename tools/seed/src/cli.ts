import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';

import type { AdminServices } from './operations';
import { run } from './run';
import type { SeedTarget } from './target';

/** Inicializa o Admin SDK: no emulador as variáveis *_EMULATOR_HOST precedem o app. */
function connect(target: SeedTarget): AdminServices {
  Object.assign(process.env, target.env);
  const app = initializeApp({
    projectId: target.projectId,
    storageBucket: target.bucket,
    ...(target.mode === 'project' ? { credential: applicationDefault() } : {}),
  });
  return {
    auth: getAuth(app),
    db: getFirestore(app),
    storage: getStorage(app),
    bucket: target.bucket,
  };
}

run(process.argv.slice(2), process.env, {
  connect,
  log: (message) => console.warn(message),
  now: () => new Date(),
})
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
