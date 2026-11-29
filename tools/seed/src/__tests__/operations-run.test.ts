import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import { buildDemoDataset, DEFAULT_SEED_PASSWORD, type DemoDataset } from '../demo-data';
import { resetSeedData, seedDemoData, seedUids } from '../operations';
import { run, USAGE, type RunDependencies } from '../run';
import { downloadUrl, EMULATOR_DEFAULTS, type SeedTarget } from '../target';
import { createFakeAdmin, type FakeAdmin } from './fake-admin';

const NOW = new Date('2026-11-29T12:00:00.000Z');
const TARGET = { bucket: 'demo-nexpay.appspot.com', storageOrigin: 'http://127.0.0.1:9199' };

let admin: FakeAdmin;
let dataset: DemoDataset;

beforeEach(() => {
  admin = createFakeAdmin();
  dataset = buildDemoDataset({
    now: NOW,
    documentUrl: (doc) => downloadUrl(TARGET, doc.objectPath, doc.token),
  });
});

const pathsOf = (collection: string) =>
  [...admin.docs.keys()].filter((p) => p.startsWith(`${collection}/`)).sort();

describe('seedDemoData', () => {
  it('grava contas, lançamentos, propostas, auditoria, documentos e logins', async () => {
    const summary = await seedDemoData(admin.services, dataset, {
      password: 'senha-teste-1',
      enableDemoAccess: false,
    });

    expect(summary).toEqual({ documents: 0, files: 0, authUsers: 0, clients: 7, analysts: 2 });
    expect(pathsOf('users')).toHaveLength(7);
    expect(pathsOf('transactions')).toHaveLength(dataset.transactions.length);
    expect(pathsOf('consignado_requests')).toHaveLength(dataset.consignadoRequests.length);
    expect(pathsOf('audit_logs')).toHaveLength(dataset.auditLogs.length);
    expect(admin.docs.has('config/demo')).toBe(false);

    // O documento users/{uid} não repete o uid (vem do ID do documento).
    const { uid: _uid, ...ana } = dataset.clients[0]!.account;
    expect(admin.docs.get('users/seed-ana')).toEqual(ana);
    const tx = dataset.transactions[0]!;
    expect(admin.docs.get(`transactions/${tx.id}`)).toEqual(tx);
  });

  it('cria analistas com a claim e clientes sem ela, com a senha informada', async () => {
    await seedDemoData(admin.services, dataset, {
      password: 'senha-teste-1',
      enableDemoAccess: false,
    });
    expect(admin.users.get('seed-analista')).toMatchObject({
      email: 'analista@example.com',
      password: 'senha-teste-1',
      emailVerified: true,
      claims: { role: 'analyst' },
    });
    expect(admin.users.get('seed-ana')).toMatchObject({
      email: 'ana@example.com',
      displayName: 'Ana Beatriz Souza',
    });
    expect(admin.users.get('seed-ana')?.claims).toBeUndefined();
    expect(admin.users.size).toBe(9);
  });

  it('envia um PDF por conta com documento, com o token da URL gravada', async () => {
    await seedDemoData(admin.services, dataset, {
      password: 'senha-teste-1',
      enableDemoAccess: false,
    });
    expect(admin.files.size).toBe(dataset.documents.length);
    for (const document of dataset.documents) {
      const file = admin.files.get(document.objectPath);
      expect(file?.contentType).toBe('application/pdf');
      expect(file?.data.toString('latin1').startsWith('%PDF-1.4')).toBe(true);
      const account = admin.docs.get(`users/${document.uid}`);
      expect(account?.kycDocumentUrl).toContain(`token=${file?.token ?? ''}`);
    }
  });

  it('libera o acesso demo só quando pedido', async () => {
    await seedDemoData(admin.services, dataset, {
      password: 'senha-teste-1',
      enableDemoAccess: true,
    });
    expect(admin.docs.get('config/demo')).toEqual({ enabled: true });
  });

  it('é idempotente: rodar de novo recria o mesmo cenário e atualiza logins existentes', async () => {
    await seedDemoData(admin.services, dataset, {
      password: 'senha-teste-1',
      enableDemoAccess: false,
    });
    const snapshot = new Map(admin.docs);
    const summary = await seedDemoData(admin.services, dataset, {
      password: 'outra-senha-2',
      enableDemoAccess: false,
    });
    expect(admin.docs).toEqual(snapshot);
    expect(summary.authUsers).toBe(9);
    expect(admin.users.get('seed-bruno')?.password).toBe('outra-senha-2');
    expect(admin.users.get('seed-analista')?.claims).toEqual({ role: 'analyst' });
  });

  it('propaga erro inesperado do Auth', async () => {
    jest
      .spyOn(admin.auth, 'updateUser')
      .mockRejectedValueOnce(Object.assign(new Error('quota'), { code: 'auth/quota-exceeded' }));
    await expect(
      seedDemoData(admin.services, dataset, { password: 'senha-teste-1', enableDemoAccess: false }),
    ).rejects.toThrow('quota');
  });

  it('recusa documento sem conta correspondente', async () => {
    const broken = {
      ...dataset,
      documents: [{ ...dataset.documents[0]!, uid: 'seed-fantasma' }],
    };
    await expect(
      seedDemoData(admin.services, broken, { password: 'senha-teste-1', enableDemoAccess: false }),
    ).rejects.toThrow('Documento sem conta');
  });
});

describe('resetSeedData', () => {
  it('remove o que pertence às contas seed, inclusive o criado durante a demo', async () => {
    await seedDemoData(admin.services, dataset, {
      password: 'senha-teste-1',
      enableDemoAccess: true,
    });
    // Durante a demo: a Ana envia um Pix e um analista aprova um cliente real.
    admin.docs.set('transactions/pix-feito-no-app', { accountId: 'seed-ana', type: 'PIX_OUT' });
    admin.docs.set('users/cliente-real', { fullName: 'Cliente Real' });
    admin.docs.set('transactions/kyc-bonus-cliente-real', { accountId: 'cliente-real' });
    admin.docs.set('audit_logs/kyc-cliente-real', {
      accountId: 'cliente-real',
      analystId: 'seed-analista',
    });
    admin.files.set('kyc/cliente-real/rg.jpg', {
      data: Buffer.from('x'),
      contentType: 'image/jpeg',
    });

    const before = admin.docs.size;
    const summary = await resetSeedData(admin.services, dataset);

    expect(summary.documents).toBe(before - 3 - 1); // sobram 3 docs reais + config/demo
    expect([...admin.docs.keys()].sort()).toEqual([
      'audit_logs/kyc-cliente-real',
      'config/demo',
      'transactions/kyc-bonus-cliente-real',
      'users/cliente-real',
    ]);
    expect([...admin.files.keys()]).toEqual(['kyc/cliente-real/rg.jpg']);
    expect(summary.files).toBe(dataset.documents.length);
    expect(summary.authUsers).toBe(9);
    const { clients, analysts } = seedUids(dataset);
    expect(admin.calls.deleteUsers.at(-1)).toEqual([...clients, ...analysts]);
  });

  it('não falha quando não há nada para remover', async () => {
    await expect(resetSeedData(admin.services, dataset)).resolves.toEqual({
      documents: 0,
      files: 0,
      authUsers: 0,
    });
    expect(admin.calls.deleteUsers).toEqual([]);
  });
});

describe('run (CLI)', () => {
  let logs: string[];
  let connected: SeedTarget[];
  let deps: RunDependencies;

  beforeEach(() => {
    logs = [];
    connected = [];
    deps = {
      connect: (target) => {
        connected.push(target);
        return admin.services;
      },
      log: (message) => logs.push(message),
      now: () => NOW,
    };
  });

  it.each([
    [['--help'], 0],
    [['-h'], 0],
    [[], 1],
    [['popular'], 1],
  ])('mostra a ajuda para %p (saída %i)', async (argv, code) => {
    await expect(run(argv, {}, deps)).resolves.toBe(code);
    expect(logs).toEqual([USAGE]);
    expect(connected).toEqual([]);
  });

  it('recusa opção desconhecida', async () => {
    await expect(run(['seed', '--force'], {}, deps)).resolves.toBe(1);
    expect(logs[0]).toContain("Unknown option '--force'");
    expect(logs[0]).toContain(USAGE);
  });

  it('popula o emulador com a senha padrão e o acesso demo', async () => {
    await expect(run(['seed', '--demo-access'], {}, deps)).resolves.toBe(0);
    expect(connected).toEqual([
      expect.objectContaining({ mode: 'emulator', env: EMULATOR_DEFAULTS }),
    ]);
    expect(admin.users.get('seed-ana')?.password).toBe(DEFAULT_SEED_PASSWORD);
    expect(admin.docs.get('config/demo')).toEqual({ enabled: true });
    expect(logs[0]?.split('\n')).toEqual([
      'Seed concluído no emulador local (demo-nexpay): 7 clientes e 2 analistas.',
      'Analistas: analista@example.com, supervisora@example.com',
      expect.stringMatching(/^Clientes: ana@example.com, bruno@example.com/),
      'Senha: a padrão documentada no README.',
      'Acesso Demo Rápido liberado (config/demo).',
    ]);
  });

  it('usa SEED_PASSWORD quando definida', async () => {
    await run(['seed'], { SEED_PASSWORD: 'minha-senha-9' }, deps);
    expect(admin.users.get('seed-ana')?.password).toBe('minha-senha-9');
    expect(logs[0]).toContain('Senha: a definida em SEED_PASSWORD.');
    expect(logs[0]).not.toContain('Acesso Demo');
  });

  it('executa o reset', async () => {
    await run(['seed'], {}, deps);
    logs = [];
    await expect(run(['reset'], {}, deps)).resolves.toBe(0);
    const seeded =
      dataset.clients.length +
      dataset.transactions.length +
      dataset.consignadoRequests.length +
      dataset.auditLogs.length;
    expect(logs).toEqual([
      `Reset concluído no emulador local (demo-nexpay): ${seeded} documentos, ${dataset.documents.length} arquivos e 9 logins removidos.`,
    ]);
    expect(admin.docs.size).toBe(0);
  });

  it('em projeto real exige confirmação, bucket e senha própria, sem conectar antes', async () => {
    await expect(run(['seed', '--project', 'nexpay-demo'], {}, deps)).resolves.toBe(1);
    expect(logs.at(-1)).toContain('--confirm nexpay-demo');

    await expect(
      run(
        ['seed', '--project', 'nexpay-demo', '--confirm', 'nexpay-demo', '--bucket', 'b'],
        {},
        deps,
      ),
    ).resolves.toBe(1);
    expect(logs.at(-1)).toBe(
      'Defina SEED_PASSWORD (mínimo de 8 caracteres) para gravar em projeto real.',
    );

    await expect(
      run(
        ['seed', '--project', 'nexpay-demo', '--confirm', 'nexpay-demo', '--bucket', 'b'],
        { SEED_PASSWORD: 'curta' },
        deps,
      ),
    ).resolves.toBe(1);
    expect(connected).toEqual([]);
  });

  it('grava no projeto real confirmado com URLs do Storage de produção', async () => {
    admin = createFakeAdmin('nexpay-demo.firebasestorage.app');
    const code = await run(
      [
        'seed',
        '--project',
        'nexpay-demo',
        '--confirm',
        'nexpay-demo',
        '--bucket',
        'nexpay-demo.firebasestorage.app',
      ],
      { SEED_PASSWORD: 'senha-forte-demo' },
      deps,
    );
    expect(code).toBe(0);
    expect(connected[0]).toMatchObject({ mode: 'project', projectId: 'nexpay-demo' });
    expect(admin.docs.get('users/seed-carla')?.kycDocumentUrl).toMatch(
      /^https:\/\/firebasestorage\.googleapis\.com\/v0\/b\/nexpay-demo\.firebasestorage\.app\/o\/kyc%2Fseed-carla%2F/,
    );
    expect(logs[0]).toContain('Seed concluído no projeto nexpay-demo');
  });

  it('propaga erros que não são de configuração', async () => {
    deps.connect = () => {
      throw new Error('credenciais inválidas');
    };
    await expect(run(['reset'], {}, deps)).rejects.toThrow('credenciais inválidas');
  });
});
