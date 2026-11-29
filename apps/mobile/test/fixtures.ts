import type { ConsignadoRequest, Transaction, UserAccount } from '@nexpay/shared';

/** Dados fictícios para testes. CPF é válido apenas matematicamente. */

export const NOW = '2026-11-28T15:30:00.000Z';
export const STORAGE_BUCKET = 'demo-nexpay.appspot.com';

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
  accountStatus: 'PENDING_KYC',
  balance: 0,
  monthlyIncome: 300_000,
  createdAt: NOW,
  updatedAt: NOW,
};

export const approvedAccount: UserAccount = {
  ...pendingAccount,
  accountStatus: 'APPROVED',
  balance: 50_000,
  kycDocumentUrl: `https://firebasestorage.googleapis.com/v0/b/${STORAGE_BUCKET}/o/kyc%2Fuser-123%2Fdoc.jpg?alt=media`,
};

export function transaction(overrides: Partial<Transaction> = {}): Transaction {
  return {
    id: 'tx-1',
    accountId: 'user-123',
    type: 'PIX_OUT',
    amount: 2_500,
    description: 'Almoço',
    pixKey: 'joao@example.com',
    createdAt: NOW,
    ...overrides,
  };
}

/** R$ 10.000 em 24x a 1,8% a.m. → parcela R$ 516,81 (renda R$ 3.000 → margem R$ 1.050). */
export function proposal(overrides: Partial<ConsignadoRequest> = {}): ConsignadoRequest {
  return {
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
    ...overrides,
  };
}
