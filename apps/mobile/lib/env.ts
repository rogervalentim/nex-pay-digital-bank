import { z } from 'zod';

/**
 * Configuração pública do Firebase. As variáveis EXPO_PUBLIC_* precisam ser
 * referenciadas literalmente para o Expo inliná-las no bundle.
 */
const clientEnvSchema = z.object({
  firebase: z.object({
    apiKey: z.string().min(1),
    authDomain: z.string().min(1),
    projectId: z.string().min(1),
    storageBucket: z.string().min(1),
    messagingSenderId: z.string().min(1),
    appId: z.string().min(1),
  }),
  useEmulators: z.boolean(),
  emulatorHost: z.string().min(1),
});

export type ClientEnv = z.infer<typeof clientEnvSchema>;

export type EnvResult = { ok: true; env: ClientEnv } | { ok: false; missing: string[] };

const ENV_NAMES: Record<keyof ClientEnv['firebase'], string> = {
  apiKey: 'EXPO_PUBLIC_FIREBASE_API_KEY',
  authDomain: 'EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN',
  projectId: 'EXPO_PUBLIC_FIREBASE_PROJECT_ID',
  storageBucket: 'EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET',
  messagingSenderId: 'EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID',
  appId: 'EXPO_PUBLIC_FIREBASE_APP_ID',
};

let cached: EnvResult | null = null;

export function readClientEnv(): EnvResult {
  if (cached) return cached;

  const result = clientEnvSchema.safeParse({
    firebase: {
      apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
      authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
      projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
      storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET,
      messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
      appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
    },
    useEmulators: process.env.EXPO_PUBLIC_USE_FIREBASE_EMULATORS === 'true',
    emulatorHost: process.env.EXPO_PUBLIC_FIREBASE_EMULATOR_HOST || '127.0.0.1',
  });

  cached = result.success
    ? { ok: true, env: result.data }
    : {
        ok: false,
        missing: result.error.issues
          .map((issue) => issue.path[1])
          .filter((key): key is keyof ClientEnv['firebase'] => typeof key === 'string')
          .map((key) => ENV_NAMES[key]),
      };
  return cached;
}

/** Variante para quem já passou pelo gate de configuração do layout raiz. */
export function requireClientEnv(): ClientEnv {
  const result = readClientEnv();
  if (!result.ok) {
    throw new Error(`Firebase não configurado: ${result.missing.join(', ')}`);
  }
  return result.env;
}
