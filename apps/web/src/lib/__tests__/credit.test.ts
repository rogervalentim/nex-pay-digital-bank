import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { ConsignadoRequest } from '@nexpay/shared';
import type { DocumentData, Firestore } from 'firebase/firestore';

import { auditLogSource, AUDIT_LOG_LIMIT } from '@/lib/firestore/audit';
import {
  approveConsignado,
  creditQueueSource,
  fetchCommittedInstallments,
  fetchCreditReviewContext,
  rejectConsignado,
} from '@/lib/firestore/credit';
import { createFakeStore, fakeSnapshot, type FakeStore } from '@/test/fake-firestore';
import { analyst, approvedAccount, loanRequest } from '@/test/fixtures';

let store: FakeStore;
/** Resultado da consulta de consignados aprovados (getDocs). */
let approvedLoans: ConsignadoRequest[];
let getDocsCalls: unknown[];

jest.mock('firebase/firestore', () => ({
  collection: (_db: unknown, name: string) => ({ path: name }),
  doc: (_db: unknown, col: string, id: string) => ({ path: `${col}/${id}` }),
  query: (...parts: unknown[]) => ({ parts }),
  where: (...args: unknown[]) => ({ where: args }),
  orderBy: (...args: unknown[]) => ({ orderBy: args }),
  limit: (n: number) => ({ limit: n }),
  getDoc: (ref: { path: string }) => store.getDoc(ref),
  getDocs: (q: unknown) => {
    getDocsCalls.push(q);
    return Promise.resolve({
      docs: approvedLoans.map((l) => fakeSnapshot(`consignado_requests/${l.id}`, l)),
    });
  },
  runTransaction: (db: unknown, fn: Parameters<FakeStore['runTransaction']>[1]) =>
    store.runTransaction(db, fn),
}));

const db = {} as Firestore;
const FIXED_NOW = '2026-11-29T12:00:00.000Z';
const { uid: _uid, ...accountData } = approvedAccount;

const otherLoan = (monthlyInstallmentAmount: number): ConsignadoRequest => ({
  ...loanRequest,
  id: `old-${monthlyInstallmentAmount}`,
  status: 'APPROVED',
  monthlyInstallmentAmount,
});

beforeEach(() => {
  jest.useFakeTimers({ now: new Date(FIXED_NOW), doNotFake: ['nextTick', 'setImmediate'] });
  store = createFakeStore({
    'users/user-123': accountData,
    'consignado_requests/loan-1': loanRequest,
  });
  approvedLoans = [];
  getDocsCalls = [];
});

afterEach(() => {
  jest.useRealTimers();
});

describe('fontes em tempo real', () => {
  it('fila de crédito: propostas UNDER_REVIEW em ordem de chegada', () => {
    expect(creditQueueSource.query(db)).toEqual({
      parts: [
        { path: 'consignado_requests' },
        { where: ['status', '==', 'UNDER_REVIEW'] },
        { orderBy: ['createdAt', 'asc'] },
      ],
    });
  });

  it('auditoria: mais recentes primeiro, com limite', () => {
    expect(auditLogSource.query(db)).toEqual({
      parts: [
        { path: 'audit_logs' },
        { orderBy: ['createdAt', 'desc'] },
        { limit: AUDIT_LOG_LIMIT },
      ],
    });
  });
});

describe('margem comprometida', () => {
  it('consulta aprovados da conta e soma as parcelas, ignorando a própria proposta', async () => {
    approvedLoans = [otherLoan(20_000), otherLoan(15_000), { ...loanRequest, status: 'APPROVED' }];
    await expect(fetchCommittedInstallments(db, 'user-123', 'loan-1')).resolves.toBe(35_000);
    expect(getDocsCalls[0]).toEqual({
      parts: [
        { path: 'consignado_requests' },
        { where: ['accountId', '==', 'user-123'] },
        { where: ['status', '==', 'APPROVED'] },
      ],
    });
  });

  it('carrega o contexto de análise (conta + margem comprometida)', async () => {
    approvedLoans = [otherLoan(20_000)];
    await expect(fetchCreditReviewContext(db, 'user-123', 'loan-1')).resolves.toEqual({
      account: approvedAccount,
      committedInstallments: 20_000,
    });
  });

  it('falha com mensagem clara para conta inexistente ou inconsistente', async () => {
    store.docs.delete('users/user-123');
    await expect(fetchCreditReviewContext(db, 'user-123', 'loan-1')).rejects.toThrow(
      'Conta do cliente não encontrada.',
    );
    store.docs.set('users/user-123', { ...accountData, balance: -1 });
    await expect(fetchCreditReviewContext(db, 'user-123', 'loan-1')).rejects.toThrow(
      'inconsistentes',
    );
  });
});

describe('approveConsignado', () => {
  it('aprova atomicamente: status, saldo, lançamento e auditoria', async () => {
    await approveConsignado(db, 'loan-1', analyst, 'Margem livre');

    expect(store.writes).toHaveLength(4);
    expect(store.writeTo('consignado_requests/loan-1')?.data).toEqual({
      status: 'APPROVED',
      reviewedBy: 'analyst-1',
      reviewNotes: 'Margem livre',
      updatedAt: FIXED_NOW,
    });
    expect(store.writeTo('users/user-123')?.data).toEqual({
      balance: 1_010_000, // R$ 100 de saldo + R$ 10.000 de crédito
      lastCreditTransactionId: 'consignado-loan-1',
      updatedAt: FIXED_NOW,
    });
    expect(store.writeTo('transactions/consignado-loan-1')?.data).toEqual({
      id: 'consignado-loan-1',
      accountId: 'user-123',
      type: 'CONSIGNADO_CREDIT',
      amount: 1_000_000,
      description: 'Crédito consignado em 24x',
      createdAt: FIXED_NOW,
    });
    expect(store.writeTo('audit_logs/credit-loan-1')?.data).toEqual({
      id: 'credit-loan-1',
      action: 'CREDIT_APPROVED',
      targetId: 'loan-1',
      accountId: 'user-123',
      accountName: 'Maria da Silva',
      analystId: 'analyst-1',
      analystLabel: 'analista@nexpay.dev',
      amount: 1_000_000,
      notes: 'Margem livre',
      createdAt: FIXED_NOW,
    });
  });

  it('aceita aprovação sem observação', async () => {
    await approveConsignado(db, 'loan-1', analyst);
    expect(store.writeTo('consignado_requests/loan-1')?.data.reviewNotes).toBeUndefined();
  });

  it('considera consignados já aprovados na margem', async () => {
    approvedLoans = [otherLoan(60_000)]; // sobra R$ 450 < parcela de R$ 516,81
    await expect(approveConsignado(db, 'loan-1', analyst)).rejects.toThrow('excede a margem');
    expect(store.writes).toHaveLength(0);
  });

  it('não consulta margem nem abre transação se a proposta não existir', async () => {
    store.docs.delete('consignado_requests/loan-1');
    await expect(approveConsignado(db, 'loan-1', analyst)).rejects.toThrow(
      'Proposta não encontrada',
    );
    expect(getDocsCalls).toHaveLength(0);
  });

  it.each([
    [
      'proposta analisada por outro analista',
      { 'consignado_requests/loan-1': { ...loanRequest, status: 'REJECTED' } },
      'já foi analisada',
    ],
    [
      'parcela adulterada',
      { 'consignado_requests/loan-1': { ...loanRequest, monthlyInstallmentAmount: 1_000 } },
      'diverge do cálculo',
    ],
    [
      'conta ainda em KYC',
      { 'users/user-123': { ...accountData, accountStatus: 'PENDING_KYC' } },
      'ainda não foi aprovada',
    ],
  ])('bloqueia sem gravar: %s', async (_, overrides, message) => {
    for (const [path, data] of Object.entries(overrides) as [string, DocumentData][]) {
      store.docs.set(path, data);
    }
    await expect(approveConsignado(db, 'loan-1', analyst)).rejects.toThrow(message);
    expect(store.writes).toHaveLength(0);
  });

  it('falha se a conta sumir entre a leitura e a transação', async () => {
    store.docs.delete('users/user-123');
    await expect(approveConsignado(db, 'loan-1', analyst)).rejects.toThrow(
      'Conta do cliente não encontrada',
    );
  });
});

describe('rejectConsignado', () => {
  const notes = 'Renda não comprovada pelo cliente';

  it('reprova com justificativa e auditoria, sem movimentar saldo', async () => {
    await rejectConsignado(db, 'loan-1', notes, analyst);

    expect(store.writes.map((w) => w.path)).toEqual([
      'consignado_requests/loan-1',
      'audit_logs/credit-loan-1',
    ]);
    expect(store.writeTo('consignado_requests/loan-1')?.data).toEqual({
      status: 'REJECTED',
      reviewedBy: 'analyst-1',
      reviewNotes: notes,
      updatedAt: FIXED_NOW,
    });
    expect(store.writeTo('audit_logs/credit-loan-1')?.data).toMatchObject({
      action: 'CREDIT_REJECTED',
      notes,
    });
  });

  it('bloqueia proposta inexistente ou já analisada', async () => {
    store.docs.set('consignado_requests/loan-1', { ...loanRequest, status: 'APPROVED' });
    await expect(rejectConsignado(db, 'loan-1', notes, analyst)).rejects.toThrow(
      'já foi analisada',
    );
    store.docs.delete('consignado_requests/loan-1');
    await expect(rejectConsignado(db, 'loan-1', notes, analyst)).rejects.toThrow(
      'Proposta não encontrada',
    );
    expect(store.writes).toHaveLength(0);
  });
});
