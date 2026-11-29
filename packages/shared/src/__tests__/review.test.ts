import { describe, expect, it } from '@jest/globals';

import {
  checkConsignadoApprovable,
  checkConsignadoRejectable,
  checkKycApprovable,
  checkKycReviewable,
  sumCommittedInstallments,
  type CreditReviewInput,
} from '../domain/review';
import type { ConsignadoRequest } from '../types/consignado';
import { consignadoRequestFixture, userAccountFixture } from './fixtures';

const DOC_URL = 'https://storage.example.com/kyc/user-123.jpg';

describe('checkKycReviewable', () => {
  it('permite revisar conta pendente', () => {
    expect(checkKycReviewable({ accountStatus: 'PENDING_KYC' })).toEqual({ ok: true, value: true });
  });

  it.each(['APPROVED', 'REJECTED'] as const)('bloqueia conta já %s', (accountStatus) => {
    expect(checkKycReviewable({ accountStatus })).toMatchObject({
      ok: false,
      error: 'NOT_PENDING_KYC',
    });
  });
});

describe('checkKycApprovable', () => {
  it('aprova conta pendente com documento enviado', () => {
    expect(checkKycApprovable({ accountStatus: 'PENDING_KYC', kycDocumentUrl: DOC_URL }).ok).toBe(
      true,
    );
  });

  it('exige documento enviado', () => {
    expect(checkKycApprovable({ accountStatus: 'PENDING_KYC' })).toMatchObject({
      ok: false,
      error: 'MISSING_DOCUMENT',
    });
    expect(checkKycApprovable({ accountStatus: 'PENDING_KYC', kycDocumentUrl: '' })).toMatchObject({
      error: 'MISSING_DOCUMENT',
    });
  });

  it('prioriza o status: conta já analisada não pode ser aprovada', () => {
    expect(
      checkKycApprovable({ accountStatus: 'APPROVED', kycDocumentUrl: DOC_URL }),
    ).toMatchObject({ ok: false, error: 'NOT_PENDING_KYC' });
  });
});

describe('sumCommittedInstallments', () => {
  const loan = (overrides: Partial<ConsignadoRequest>) => ({
    ...consignadoRequestFixture,
    status: 'APPROVED' as const,
    ...overrides,
  });

  it('soma apenas consignados aprovados da própria conta, excluindo a proposta atual', () => {
    const requests = [
      loan({ id: 'a', monthlyInstallmentAmount: 10_000 }),
      loan({ id: 'b', monthlyInstallmentAmount: 20_000 }),
      loan({ id: 'c', monthlyInstallmentAmount: 40_000, status: 'UNDER_REVIEW' }),
      loan({ id: 'd', monthlyInstallmentAmount: 80_000, status: 'REJECTED' }),
      loan({ id: 'e', monthlyInstallmentAmount: 160_000, accountId: 'outra-conta' }),
      loan({ id: 'atual', monthlyInstallmentAmount: 320_000 }),
    ];
    expect(sumCommittedInstallments(requests, 'user-123', 'atual')).toBe(30_000);
    expect(sumCommittedInstallments(requests, 'user-123')).toBe(350_000);
  });

  it('retorna zero sem consignados aprovados', () => {
    expect(sumCommittedInstallments([], 'user-123')).toBe(0);
  });
});

describe('checkConsignadoRejectable', () => {
  it('permite reprovar proposta em análise', () => {
    expect(checkConsignadoRejectable({ status: 'UNDER_REVIEW' }).ok).toBe(true);
  });

  it.each(['APPROVED', 'REJECTED'] as const)('bloqueia proposta já %s', (status) => {
    expect(checkConsignadoRejectable({ status })).toMatchObject({
      ok: false,
      error: 'NOT_UNDER_REVIEW',
    });
  });
});

describe('checkConsignadoApprovable', () => {
  const approvedAccount = {
    uid: 'user-123',
    accountStatus: 'APPROVED',
    monthlyIncome: userAccountFixture.monthlyIncome, // R$ 3.000 → margem R$ 1.050
  } as const;

  const base: CreditReviewInput = {
    request: consignadoRequestFixture, // R$ 10.000 em 24x a 1,8% = R$ 516,81
    account: approvedAccount,
    committedInstallments: 0,
  };

  it('aprova proposta consistente e devolve a simulação', () => {
    const result = checkConsignadoApprovable(base);
    expect(result.ok).toBe(true);
    expect(result.ok && result.value.monthlyInstallmentAmount).toBe(51_681);
    expect(result.ok && result.value.availableMargin).toBe(105_000);
  });

  it('aprova quando a margem restante ainda comporta a parcela', () => {
    expect(checkConsignadoApprovable({ ...base, committedInstallments: 53_319 }).ok).toBe(true);
  });

  it.each([
    [
      'proposta já analisada',
      { request: { ...consignadoRequestFixture, status: 'APPROVED' as const } },
      'NOT_UNDER_REVIEW',
    ],
    [
      'proposta de outra conta',
      { account: { ...approvedAccount, uid: 'outra-conta' } },
      'ACCOUNT_MISMATCH',
    ],
    [
      'conta ainda em KYC',
      { account: { ...approvedAccount, accountStatus: 'PENDING_KYC' as const } },
      'ACCOUNT_NOT_APPROVED',
    ],
    [
      'conta reprovada',
      { account: { ...approvedAccount, accountStatus: 'REJECTED' as const } },
      'ACCOUNT_NOT_APPROVED',
    ],
    [
      'margem excedida por consignados já aprovados',
      { committedInstallments: 53_320 },
      'MARGIN_EXCEEDED',
    ],
    ['margem totalmente comprometida', { committedInstallments: 105_000 }, 'NO_MARGIN_AVAILABLE'],
    [
      'parcela adulterada pelo cliente',
      { request: { ...consignadoRequestFixture, monthlyInstallmentAmount: 30_000 } },
      'INSTALLMENT_MISMATCH',
    ],
    [
      'valor acima da margem',
      { request: { ...consignadoRequestFixture, requestedAmount: 5_000_000 } },
      'MARGIN_EXCEEDED',
    ],
  ])('bloqueia: %s', (_, override, error) => {
    const result = checkConsignadoApprovable({ ...base, ...override });
    expect(result).toMatchObject({ ok: false, error });
    expect(!result.ok && result.message.length > 0).toBe(true);
  });
});
