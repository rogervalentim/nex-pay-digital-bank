import { FIREBASE_STORAGE_EMULATOR_ORIGINS, FIREBASE_STORAGE_ORIGIN } from '@nexpay/shared';

/**
 * Decide onde o seed vai gravar. O padrão é sempre o Emulator Suite local:
 * um projeto real só é usado com --project e a confirmação explícita --confirm <id>.
 */

export const EMULATOR_DEFAULTS = {
  FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080',
  FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099',
  FIREBASE_STORAGE_EMULATOR_HOST: '127.0.0.1:9199',
} as const;

export const DEFAULT_EMULATOR_PROJECT = 'demo-nexpay';

type EmulatorVar = keyof typeof EMULATOR_DEFAULTS;
const EMULATOR_VARS = Object.keys(EMULATOR_DEFAULTS) as EmulatorVar[];

export interface CliOptions {
  project?: string;
  bucket?: string;
  confirm?: string;
}

export interface SeedTarget {
  mode: 'emulator' | 'project';
  projectId: string;
  bucket: string;
  /** Origem das URLs de download gravadas nas contas (vista pelo backoffice). */
  storageOrigin: string;
  /** Variáveis de ambiente a aplicar antes de inicializar o Admin SDK. */
  env: Partial<Record<EmulatorVar, string>>;
}

export class TargetError extends Error {
  override name = 'TargetError';
}

export function resolveTarget(
  options: CliOptions,
  env: Readonly<Record<string, string | undefined>>,
): SeedTarget {
  const configured = EMULATOR_VARS.filter((name) => env[name]);

  if (configured.length > 0 && configured.length < EMULATOR_VARS.length) {
    const missing = EMULATOR_VARS.filter((name) => !env[name]);
    throw new TargetError(
      `Emuladores configurados pela metade (faltam ${missing.join(', ')}). ` +
        'Defina todos ou nenhum para não misturar emulador e produção.',
    );
  }

  const useProject = configured.length === 0 && options.project !== undefined;

  if (!useProject) {
    const emulatorEnv = Object.fromEntries(
      EMULATOR_VARS.map((name) => [name, env[name] ?? EMULATOR_DEFAULTS[name]]),
    ) as Record<EmulatorVar, string>;
    const storageOrigin = `http://${emulatorEnv.FIREBASE_STORAGE_EMULATOR_HOST}`;
    if (!(FIREBASE_STORAGE_EMULATOR_ORIGINS as readonly string[]).includes(storageOrigin)) {
      throw new TargetError(
        `O backoffice só aceita documentos do Storage Emulator em ${FIREBASE_STORAGE_EMULATOR_ORIGINS.join(' ou ')}.`,
      );
    }
    const projectId = options.project ?? env.GCLOUD_PROJECT ?? DEFAULT_EMULATOR_PROJECT;
    return {
      mode: 'emulator',
      projectId,
      bucket: options.bucket ?? env.FIREBASE_STORAGE_BUCKET ?? `${projectId}.appspot.com`,
      storageOrigin,
      env: emulatorEnv,
    };
  }

  const projectId = options.project as string;
  if (options.confirm !== projectId) {
    throw new TargetError(
      `Para gravar no projeto real "${projectId}", repita o ID com --confirm ${projectId}. ` +
        'Use apenas um projeto de demonstração: o seed sobrescreve as contas seed-*.',
    );
  }
  const bucket = options.bucket ?? env.FIREBASE_STORAGE_BUCKET;
  if (!bucket) {
    throw new TargetError('Informe o bucket do Storage com --bucket ou FIREBASE_STORAGE_BUCKET.');
  }
  return { mode: 'project', projectId, bucket, storageOrigin: FIREBASE_STORAGE_ORIGIN, env: {} };
}

/** URL de download no mesmo formato do SDK cliente (validada por parseKycDocumentUrl). */
export function downloadUrl(
  target: Pick<SeedTarget, 'bucket' | 'storageOrigin'>,
  objectPath: string,
  token: string,
): string {
  return `${target.storageOrigin}/v0/b/${target.bucket}/o/${encodeURIComponent(objectPath)}?alt=media&token=${token}`;
}
