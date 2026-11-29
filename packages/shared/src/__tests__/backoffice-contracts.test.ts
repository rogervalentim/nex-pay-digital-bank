import { describe, expect, it } from '@jest/globals';

import { applyTransaction, isCreditTransaction } from '../domain/balance';
import {
  ACCOUNT_STATUS_LABELS,
  AUDIT_ACTION_LABELS,
  LOAN_STATUS_LABELS,
  TRANSACTION_TYPE_LABELS,
} from '../labels';
import {
  accountStatusSchema,
  auditActionSchema,
  auditLogSchema,
  creditApprovalSchema,
  creditDecisionSchema,
  creditRejectionSchema,
  kycDecisionSchema,
  kycRejectionSchema,
  loanStatusSchema,
  loginSchema,
  transactionSchema,
  transactionTypeSchema,
} from '../schemas';
import { auditLogFixture, transactionFixture } from './fixtures';

describe('rótulos pt-BR', () => {
  it.each([
    ['status de conta', ACCOUNT_STATUS_LABELS, accountStatusSchema.options],
    ['status de proposta', LOAN_STATUS_LABELS, loanStatusSchema.options],
    ['tipo de lançamento', TRANSACTION_TYPE_LABELS, transactionTypeSchema.options],
    ['ação de auditoria', AUDIT_ACTION_LABELS, auditActionSchema.options],
  ] as const)('cobrem exatamente os valores do esquema (%s)', (_, labels, options) => {
    expect(Object.keys(labels).sort()).toEqual([...options].sort());
    for (const label of Object.values(labels)) expect(label.trim().length).toBeGreaterThan(0);
  });
});

describe('KYC_BONUS', () => {
  it('é um lançamento de crédito aceito pelo esquema', () => {
    expect(isCreditTransaction('KYC_BONUS')).toBe(true);
    expect(applyTransaction(0, { type: 'KYC_BONUS', amount: 10_000 })).toBe(10_000);
    expect(
      transactionSchema.safeParse({ ...transactionFixture, type: 'KYC_BONUS', amount: 10_000 })
        .success,
    ).toBe(true);
  });
});

describe('auditLogSchema', () => {
  it('aceita registro válido com e sem valor/observação', () => {
    expect(auditLogSchema.parse(auditLogFixture)).toEqual(auditLogFixture);
    const { amount: _amount, ...withoutAmount } = auditLogFixture;
    expect(
      auditLogSchema.safeParse({ ...withoutAmount, action: 'KYC_REJECTED', notes: 'Ilegível' })
        .success,
    ).toBe(true);
  });

  it.each([
    ['ação desconhecida', { action: 'CREDIT_PAID' }, ['action']],
    ['valor zero', { amount: 0 }, ['amount']],
    ['analista vazio', { analystId: '' }, ['analystId']],
    ['data inválida', { createdAt: 'hoje' }, ['createdAt']],
    ['observação longa demais', { notes: 'x'.repeat(1001) }, ['notes']],
  ])('rejeita %s', (_, override, path) => {
    const result = auditLogSchema.safeParse({ ...auditLogFixture, ...override });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(path);
  });
});

describe('loginSchema', () => {
  it('normaliza o e-mail', () => {
    expect(loginSchema.parse({ email: ' Ana@NexPay.dev ', password: '123456' })).toEqual({
      email: 'ana@nexpay.dev',
      password: '123456',
    });
  });

  it('exige e-mail válido e senha com 6+ caracteres', () => {
    const result = loginSchema.safeParse({ email: 'ana@', password: '123' });
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((i) => i.path[0])).toEqual(['email', 'password']);
    expect(result.error?.issues[1]?.message).toBe('A senha deve ter no mínimo 6 caracteres');
  });
});

describe('formulários de decisão', () => {
  it('kycRejectionSchema exige motivo entre 10 e 500 caracteres', () => {
    expect(kycRejectionSchema.safeParse({ rejectionReason: 'curto' }).success).toBe(false);
    expect(kycRejectionSchema.safeParse({ rejectionReason: 'x'.repeat(501) }).success).toBe(false);
    expect(kycRejectionSchema.parse({ rejectionReason: '  Documento ilegível  ' })).toEqual({
      rejectionReason: 'Documento ilegível',
    });
  });

  it('creditApprovalSchema aceita observação opcional', () => {
    expect(creditApprovalSchema.safeParse({}).success).toBe(true);
    expect(creditApprovalSchema.safeParse({ reviewNotes: 'ok' }).success).toBe(true);
    expect(creditApprovalSchema.safeParse({ reviewNotes: 'x'.repeat(1001) }).success).toBe(false);
  });

  it('creditRejectionSchema exige justificativa', () => {
    expect(creditRejectionSchema.safeParse({ reviewNotes: 'não' }).success).toBe(false);
    expect(creditRejectionSchema.safeParse({ reviewNotes: 'Margem comprometida' }).success).toBe(
      true,
    );
  });

  it('esquemas de decisão reaproveitam as mesmas regras', () => {
    expect(
      kycDecisionSchema.safeParse({ decision: 'REJECTED', rejectionReason: 'curto' }).success,
    ).toBe(false);
    expect(
      creditDecisionSchema.safeParse({ decision: 'REJECTED', reviewNotes: 'curto' }).success,
    ).toBe(false);
  });
});
