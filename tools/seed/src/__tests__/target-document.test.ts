import { describe, expect, it } from '@jest/globals';
import { parseKycDocumentUrl } from '@nexpay/shared';

import { buildDemoDocumentPdf } from '../document';
import {
  DEFAULT_EMULATOR_PROJECT,
  downloadUrl,
  EMULATOR_DEFAULTS,
  resolveTarget,
  TargetError,
} from '../target';

describe('resolveTarget', () => {
  it('usa o emulador local por padrão', () => {
    expect(resolveTarget({}, {})).toEqual({
      mode: 'emulator',
      projectId: DEFAULT_EMULATOR_PROJECT,
      bucket: 'demo-nexpay.appspot.com',
      storageOrigin: 'http://127.0.0.1:9199',
      env: EMULATOR_DEFAULTS,
    });
  });

  it('respeita emuladores, projeto e bucket já configurados', () => {
    const target = resolveTarget(
      {},
      {
        FIRESTORE_EMULATOR_HOST: 'localhost:8080',
        FIREBASE_AUTH_EMULATOR_HOST: 'localhost:9099',
        FIREBASE_STORAGE_EMULATOR_HOST: 'localhost:9199',
        GCLOUD_PROJECT: 'demo-outro',
        FIREBASE_STORAGE_BUCKET: 'demo-outro.firebasestorage.app',
      },
    );
    expect(target).toMatchObject({
      mode: 'emulator',
      projectId: 'demo-outro',
      bucket: 'demo-outro.firebasestorage.app',
      storageOrigin: 'http://localhost:9199',
    });
  });

  it('com emuladores ativos, --project apenas troca o projeto do emulador', () => {
    const target = resolveTarget({ project: 'demo-x', bucket: 'b' }, { ...EMULATOR_DEFAULTS });
    expect(target).toMatchObject({ mode: 'emulator', projectId: 'demo-x', bucket: 'b' });
  });

  it('recusa emuladores configurados pela metade', () => {
    expect(() => resolveTarget({}, { FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080' })).toThrow(
      new TargetError(
        'Emuladores configurados pela metade (faltam FIREBASE_AUTH_EMULATOR_HOST, FIREBASE_STORAGE_EMULATOR_HOST). ' +
          'Defina todos ou nenhum para não misturar emulador e produção.',
      ),
    );
  });

  it('recusa porta do Storage Emulator que o backoffice não aceita', () => {
    expect(() =>
      resolveTarget({}, { ...EMULATOR_DEFAULTS, FIREBASE_STORAGE_EMULATOR_HOST: '127.0.0.1:9999' }),
    ).toThrow(TargetError);
  });

  it('exige confirmação e bucket para um projeto real', () => {
    expect(() => resolveTarget({ project: 'nexpay-demo' }, {})).toThrow('--confirm nexpay-demo');
    expect(() => resolveTarget({ project: 'nexpay-demo', confirm: 'outro' }, {})).toThrow(
      '--confirm nexpay-demo',
    );
    expect(() => resolveTarget({ project: 'nexpay-demo', confirm: 'nexpay-demo' }, {})).toThrow(
      'Informe o bucket',
    );
  });

  it('libera o projeto real confirmado', () => {
    expect(
      resolveTarget(
        { project: 'nexpay-demo', confirm: 'nexpay-demo' },
        { FIREBASE_STORAGE_BUCKET: 'nexpay-demo.firebasestorage.app' },
      ),
    ).toEqual({
      mode: 'project',
      projectId: 'nexpay-demo',
      bucket: 'nexpay-demo.firebasestorage.app',
      storageOrigin: 'https://firebasestorage.googleapis.com',
      env: {},
    });
  });
});

describe('downloadUrl', () => {
  it('gera a URL no formato do SDK, aceita pelo validador do backoffice', () => {
    const url = downloadUrl(
      {
        bucket: 'nexpay.firebasestorage.app',
        storageOrigin: 'https://firebasestorage.googleapis.com',
      },
      'kyc/seed-ana/documento-demo.pdf',
      'tok-1',
    );
    expect(url).toBe(
      'https://firebasestorage.googleapis.com/v0/b/nexpay.firebasestorage.app/o/kyc%2Fseed-ana%2Fdocumento-demo.pdf?alt=media&token=tok-1',
    );
    expect(
      parseKycDocumentUrl(url, { bucket: 'nexpay.firebasestorage.app', uid: 'seed-ana' }),
    ).toMatchObject({ isPdf: true });
  });
});

describe('buildDemoDocumentPdf', () => {
  const pdf = buildDemoDocumentPdf('Fábio Nunes (Costa)', '78912345600').toString('latin1');

  it('gera um PDF com cabeçalho, trailer e o texto de demonstração', () => {
    expect(pdf.startsWith('%PDF-1.4\n')).toBe(true);
    expect(pdf.trimEnd().endsWith('%%EOF')).toBe(true);
    expect(pdf).toContain('DOCUMENTO DE DEMONSTRACAO');
    expect(pdf).toContain('Nao e um documento real');
    expect(pdf).toContain('CPF: 789.123.456-00');
  });

  it('remove acentos e escapa parênteses do texto', () => {
    expect(pdf).toContain('(Nome: Fabio Nunes \\(Costa\\)) Tj');
  });

  it('tem tabela xref com os offsets corretos de cada objeto', () => {
    const xrefOffset = Number(/startxref\n(\d+)\n/.exec(pdf)?.[1]);
    expect(pdf.slice(xrefOffset, xrefOffset + 4)).toBe('xref');
    const entries = [...pdf.matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => Number(m[1]));
    expect(entries).toHaveLength(5);
    entries.forEach((offset, index) => {
      expect(pdf.slice(offset).startsWith(`${index + 1} 0 obj`)).toBe(true);
    });
  });

  it('declara o tamanho exato do stream de conteúdo', () => {
    const match = /<< \/Length (\d+) >>\nstream\n([\s\S]*?)\nendstream/.exec(pdf);
    expect(Number(match?.[1])).toBe(Buffer.byteLength(match?.[2] ?? '', 'latin1'));
  });
});
