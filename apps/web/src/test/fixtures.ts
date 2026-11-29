import type { AuditLog, ConsignadoRequest, UserAccount } from '@nexpay/shared';

import type { Analyst } from '@/components/providers/auth-provider';

/** Dados fictícios para testes. CPF é válido apenas matematicamente. */

export const NOW = '2026-11-28T15:30:00.000Z';

export const STORAGE_BUCKET = 'demo-nexpay.appspot.com';

/** URL de download no formato do Firebase Storage. */
export function kycDocumentUrl(
  uid = 'user-123',
  fileName = 'documento.jpg',
  origin = 'https://firebasestorage.googleapis.com',
): string {
  return `${origin}/v0/b/${STORAGE_BUCKET}/o/kyc%2F${uid}%2F${fileName}?alt=media&token=abc-123`;
}

export const analyst: Analyst = { uid: 'analyst-1', label: 'analista@nexpay.dev', isDemo: false };

export const pendingAccount: UserAccount = {
  uid: 'user-123',
  fullName: 'Maria da Silva',
  cpf: '52998224725',
  email: 'maria@example.com',
  phone: '11987654321',
  address: {
    cep: '01310100',
    street: 'Avenida Paulista',
    number: '1000',
    neighborhood: 'Bela Vista',
    city: 'São Paulo',
    state: 'SP',
  },
  kycDocumentUrl: kycDocumentUrl(),
  accountStatus: 'PENDING_KYC',
  balance: 0,
  monthlyIncome: 300_000,
  createdAt: NOW,
  updatedAt: NOW,
};

export const approvedAccount: UserAccount = {
  ...pendingAccount,
  accountStatus: 'APPROVED',
  balance: 10_000,
};

/** R$ 10.000 em 24x a 1,8% a.m. → parcela R$ 516,81 (renda R$ 3.000 → margem R$ 1.050). */
export const loanRequest: ConsignadoRequest = {
  id: 'loan-1',
  accountId: 'user-123',
  userName: 'Maria da Silva',
  userCpf: '52998224725',
  requestedAmount: 1_000_000,
  installments: 24,
  monthlyInstallmentAmount: 51_681,
  interestRateMonthly: 0.018,
  status: 'UNDER_REVIEW',
  createdAt: NOW,
  updatedAt: NOW,
};

export function auditLog(overrides: Partial<AuditLog> = {}): AuditLog {
  return {
    id: 'credit-loan-1',
    action: 'CREDIT_APPROVED',
    targetId: 'loan-1',
    accountId: 'user-123',
    accountName: 'Maria da Silva',
    analystId: 'analyst-1',
    analystLabel: 'analista@nexpay.dev',
    amount: 1_000_000,
    createdAt: NOW,
    ...overrides,
  };
}
