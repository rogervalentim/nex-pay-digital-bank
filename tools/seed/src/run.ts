import { parseArgs } from 'node:util';

import { buildDemoDataset, DEFAULT_SEED_PASSWORD } from './demo-data';
import { resetSeedData, seedDemoData, type AdminServices } from './operations';
import { downloadUrl, resolveTarget, TargetError, type SeedTarget } from './target';

export const USAGE = `Uso: npm run seed -- [opções]      (recria os dados de demonstração)
     npm run seed:reset -- [opções] (remove os dados de demonstração)

Por padrão grava no Firebase Emulator Suite local (projeto demo-nexpay).

Opções:
  --demo-access          grava config/demo { enabled: true } (libera o "Acesso Demo Rápido")
  --project <id>         usa um projeto Firebase real (credenciais: GOOGLE_APPLICATION_CREDENTIALS)
  --confirm <id>         confirmação obrigatória ao usar --project (repita o ID)
  --bucket <nome>        bucket do Storage (padrão no emulador: <projeto>.appspot.com)
  -h, --help             mostra esta ajuda

Senha das contas: variável SEED_PASSWORD (obrigatória em projeto real).`;

export interface RunDependencies {
  /** Inicializa o Admin SDK no alvo resolvido (emulador ou projeto real). */
  connect: (target: SeedTarget) => AdminServices;
  log: (message: string) => void;
  now: () => Date;
}

/** Executa `seed` ou `reset`. Devolve o código de saída do processo. */
export async function run(
  argv: readonly string[],
  env: Readonly<Record<string, string | undefined>>,
  deps: RunDependencies,
): Promise<number> {
  let parsed;
  try {
    parsed = parseArgs({
      args: [...argv],
      allowPositionals: true,
      options: {
        project: { type: 'string' },
        confirm: { type: 'string' },
        bucket: { type: 'string' },
        'demo-access': { type: 'boolean', default: false },
        help: { type: 'boolean', short: 'h', default: false },
      },
    });
  } catch (error) {
    deps.log(`${(error as Error).message}\n\n${USAGE}`);
    return 1;
  }

  const { values, positionals } = parsed;
  const command = positionals[0];
  if (values.help || (command !== 'seed' && command !== 'reset')) {
    deps.log(USAGE);
    return values.help ? 0 : 1;
  }

  try {
    const target = resolveTarget(values, env);
    const password =
      env.SEED_PASSWORD ?? (target.mode === 'emulator' ? DEFAULT_SEED_PASSWORD : undefined);
    if (!password || password.length < 8) {
      throw new TargetError(
        'Defina SEED_PASSWORD (mínimo de 8 caracteres) para gravar em projeto real.',
      );
    }

    const where =
      target.mode === 'emulator'
        ? `emulador local (${target.projectId})`
        : `projeto ${target.projectId}`;
    const services = deps.connect(target);
    const dataset = buildDemoDataset({
      now: deps.now(),
      documentUrl: (document) => downloadUrl(target, document.objectPath, document.token),
    });

    if (command === 'reset') {
      const summary = await resetSeedData(services, dataset);
      deps.log(
        `Reset concluído no ${where}: ${summary.documents} documentos, ${summary.files} arquivos e ${summary.authUsers} logins removidos.`,
      );
      return 0;
    }

    const summary = await seedDemoData(services, dataset, {
      password,
      enableDemoAccess: values['demo-access'],
    });
    deps.log(
      [
        `Seed concluído no ${where}: ${summary.clients} clientes e ${summary.analysts} analistas.`,
        `Analistas: ${dataset.analysts.map((a) => a.email).join(', ')}`,
        `Clientes: ${dataset.clients.map((c) => c.account.email).join(', ')}`,
        env.SEED_PASSWORD
          ? 'Senha: a definida em SEED_PASSWORD.'
          : 'Senha: a padrão documentada no README.',
        values['demo-access'] ? 'Acesso Demo Rápido liberado (config/demo).' : '',
      ]
        .filter(Boolean)
        .join('\n'),
    );
    return 0;
  } catch (error) {
    if (error instanceof TargetError) {
      deps.log(error.message);
      return 1;
    }
    throw error;
  }
}
