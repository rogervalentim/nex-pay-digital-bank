import { describe, expect, it } from '@jest/globals';
import {
  checkConsignadoApprovable,
  checkKycApprovable,
  computeBalance,
  FIREBASE_STORAGE_EMULATOR_ORIGINS,
  isValidCPF,
  parseKycDocumentUrl,
  sumCommittedInstallments,
} from '@nexpay/shared';

import {
  assertDatasetMatchesContract,
  buildDemoDataset,
  cpfFromBase,
  SEED_UID_PREFIX,
  type DemoDataset,
} from '../demo-data';
import { downloadUrl } from '../target';

const NOW = new Date('2026-11-29T12:00:00.000Z');
const TARGET = { bucket: 'demo-nexpay.appspot.com', storageOrigin: 'http://127.0.0.1:9199' };

function build(): DemoDataset {
  return buildDemoDataset({
    now: NOW,
    documentUrl: (doc) => downloadUrl(TARGET, doc.objectPath, doc.token),
  });
}

const accountOf = (dataset: DemoDataset, key: string) => {
  const found = dataset.clients.find((c) => c.account.uid === `${SEED_UID_PREFIX}${key}`);
  if (!found) throw new Error(`cliente ${key} não encontrado`);
  return found.account;
};

describe('cpfFromBase', () => {
  it.each([
    ['529982247', '52998224725'],
    ['111444777', '11144477735'],
    ['123456789', '12345678909'],
  ])('calcula os dígitos verificadores de %s', (base, cpf) => {
    expect(cpfFromBase(base)).toBe(cpf);
    expect(isValidCPF(cpf)).toBe(true);
  });

  it('recusa base que não tem 9 dígitos', () => {
    expect(() => cpfFromBase('12345')).toThrow('Base de CPF inválida');
  });
});

describe('buildDemoDataset', () => {
  const dataset = build();

  it('é determinístico para o mesmo instante', () => {
    expect(build()).toEqual(dataset);
  });

  it('respeita os esquemas compartilhados', () => {
    expect(() => assertDatasetMatchesContract(dataset)).not.toThrow();
  });

  it('usa apenas dados fictícios e IDs seed-*', () => {
    for (const { account } of dataset.clients) {
      expect(account.uid.startsWith(SEED_UID_PREFIX)).toBe(true);
      expect(account.email.endsWith('@example.com')).toBe(true);
      expect(isValidCPF(account.cpf)).toBe(true);
    }
    for (const analyst of dataset.analysts) {
      expect(analyst.uid.startsWith(SEED_UID_PREFIX)).toBe(true);
      expect(analyst.email.endsWith('@example.com')).toBe(true);
    }
    const cpfs = dataset.clients.map((c) => c.account.cpf);
    expect(new Set(cpfs).size).toBe(cpfs.length);
  });

  it('mantém o saldo de cada conta igual ao extrato', () => {
    for (const { account } of dataset.clients) {
      const own = dataset.transactions.filter((t) => t.accountId === account.uid);
      expect(account.balance).toBe(computeBalance(own));
    }
  });

  it('vincula o último crédito e o último débito como o app e o backoffice fazem', () => {
    const ana = accountOf(dataset, 'ana');
    const own = dataset.transactions
      .filter((t) => t.accountId === ana.uid)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    expect(ana.lastCreditTransactionId).toBe(
      own.filter((t) => t.type === 'CONSIGNADO_CREDIT').at(-1)?.id,
    );
    expect(ana.lastDebitTransactionId).toBe(own.filter((t) => t.type === 'PIX_OUT').at(-1)?.id);
  });

  it('usa os IDs determinísticos e prefixos exigidos pelas regras', () => {
    for (const t of dataset.transactions) {
      if (t.type === 'KYC_BONUS') expect(t.id).toBe(`kyc-bonus-${t.accountId}`);
      if (t.type === 'PIX_OUT') expect(t.id).toMatch(/^pix-[A-Za-z0-9]{1,40}$/);
      if (t.type === 'CONSIGNADO_CREDIT') {
        const request = dataset.consignadoRequests.find((r) => `consignado-${r.id}` === t.id);
        expect(request).toMatchObject({ status: 'APPROVED', requestedAmount: t.amount });
      }
    }
    for (const log of dataset.auditLogs) {
      const prefix = log.action.startsWith('KYC') ? 'kyc' : 'credit';
      expect(log.id).toBe(`${prefix}-${log.targetId}`);
    }
  });

  it('registra uma auditoria para cada decisão, com o analista que decidiu', () => {
    const analysts = new Map(dataset.analysts.map((a) => [a.uid, a.email]));
    const decided = dataset.consignadoRequests.filter((r) => r.status !== 'UNDER_REVIEW');
    for (const request of decided) {
      const log = dataset.auditLogs.find((l) => l.targetId === request.id);
      expect(log?.analystId).toBe(request.reviewedBy);
      expect(analysts.get(log?.analystId ?? '')).toBe(log?.analystLabel);
    }
    const kycDecisions = dataset.clients.filter((c) => c.account.accountStatus !== 'PENDING_KYC');
    expect(dataset.auditLogs.filter((l) => l.action.startsWith('KYC'))).toHaveLength(
      kycDecisions.length,
    );
  });

  it('grava URLs de documento aceitas pelo backoffice', () => {
    const withDocument = dataset.clients.filter((c) => c.withDocument);
    expect(dataset.documents).toHaveLength(withDocument.length);
    for (const { account } of withDocument) {
      expect(
        parseKycDocumentUrl(account.kycDocumentUrl ?? '', {
          bucket: TARGET.bucket,
          uid: account.uid,
          allowedOrigins: FIREBASE_STORAGE_EMULATOR_ORIGINS,
        }),
      ).not.toBeNull();
    }
    const tokens = dataset.documents.map((d) => d.token);
    expect(new Set(tokens).size).toBe(tokens.length);
    for (const token of tokens) expect(token).toMatch(/^[A-Za-z0-9-]+$/);
  });

  it('monta a fila de KYC com documento enviado e pendente', () => {
    const pending = dataset.clients.filter((c) => c.account.accountStatus === 'PENDING_KYC');
    expect(pending.map((c) => checkKycApprovable(c.account).ok)).toEqual([true, true, false]);
    expect(accountOf(dataset, 'fabio')).toMatchObject({
      accountStatus: 'REJECTED',
      rejectionReason: expect.stringContaining('ilegível'),
    });
  });

  it('prepara uma proposta aprovável e outra bloqueada por margem', () => {
    const decisions = dataset.consignadoRequests
      .filter((r) => r.status === 'UNDER_REVIEW')
      .map((request) => {
        const account = dataset.clients.find((c) => c.account.uid === request.accountId)?.account;
        if (!account) throw new Error('conta da proposta não encontrada');
        const result = checkConsignadoApprovable({
          request,
          account,
          committedInstallments: sumCommittedInstallments(
            dataset.consignadoRequests,
            account.uid,
            request.id,
          ),
        });
        return [request.id, result.ok ? 'APROVÁVEL' : result.error];
      });
    expect(decisions).toEqual([
      ['seed-loan-bruno-1', 'APROVÁVEL'],
      ['seed-loan-gabriela-3', 'MARGIN_EXCEEDED'],
    ]);
  });

  it('distribui as datas no passado em relação ao instante do seed', () => {
    const dates = [
      ...dataset.transactions.map((t) => t.createdAt),
      ...dataset.auditLogs.map((l) => l.createdAt),
      ...dataset.clients.map((c) => c.account.createdAt),
    ];
    for (const date of dates)
      expect(Date.parse(date)).toBeLessThanOrEqual(NOW.getTime() + 86_400_000);
    expect(new Set(dates.map((d) => d.slice(0, 10))).size).toBeGreaterThan(10);
  });
});

describe('assertDatasetMatchesContract', () => {
  it('recusa dado fora do contrato', () => {
    const dataset = build();
    const broken: DemoDataset = {
      ...dataset,
      transactions: [{ ...dataset.transactions[0]!, amount: -1 }],
    };
    expect(() => assertDatasetMatchesContract(broken)).toThrow();
  });
});
