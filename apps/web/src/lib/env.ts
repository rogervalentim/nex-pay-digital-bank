import { z } from 'zod';

/**
 * Configuração pública do Firebase. As variáveis NEXT_PUBLIC_* precisam ser
 * referenciadas literalmente para o Next.js inliná-las no bundle do cliente.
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
  demoAccessEnabled: z.boolean(),
});

export type ClientEnv = z.infer<typeof clientEnvSchema>;

type EnvResult = { ok: true; env: ClientEnv } | { ok: false; missing: string[] };

const ENV_NAMES: Record<keyof ClientEnv['firebase'], string> = {
  apiKey: 'NEXT_PUBLIC_FIREBASE_API_KEY',
  authDomain: 'NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN',
  projectId: 'NEXT_PUBLIC_FIREBASE_PROJECT_ID',
  storageBucket: 'NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET',
  messagingSenderId: 'NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID',
  appId: 'NEXT_PUBLIC_FIREBASE_APP_ID',
};

let cached: EnvResult | null = null;

export function readClientEnv(): EnvResult {
  if (cached) return cached;

  const result = clientEnvSchema.safeParse({
    firebase: {
      apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
      authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
      projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
      storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
      messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
      appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
    },
    useEmulators: process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS === 'true',
    demoAccessEnabled: process.env.NEXT_PUBLIC_DEMO_ACCESS_ENABLED !== 'false',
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
