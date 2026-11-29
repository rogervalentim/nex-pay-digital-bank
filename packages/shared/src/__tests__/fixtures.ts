import type { AuditLog } from '../types/audit';
import type { ConsignadoRequest } from '../types/consignado';
import type { Transaction } from '../types/transaction';
import type { UserAccount } from '../types/user';

/** Dados fictícios para testes. CPF/CNPJ são válidos apenas matematicamente. */

export const NOW = '2026-11-28T15:30:00.000Z';

export const userAccountFixture: UserAccount = {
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

export const transactionFixture: Transaction = {
  id: 'tx-1',
  accountId: 'user-123',
  type: 'PIX_OUT',
  amount: 2_500,
  description: 'Almoço',
  pixKey: 'destino@example.com',
  counterpartyName: 'João Souza',
  createdAt: NOW,
};

export const consignadoRequestFixture: ConsignadoRequest = {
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

export const auditLogFixture: AuditLog = {
  id: 'credit-loan-1',
  action: 'CREDIT_APPROVED',
  targetId: 'loan-1',
  accountId: 'user-123',
  accountName: 'Maria da Silva',
  analystId: 'analyst-1',
  analystLabel: 'analista@nexpay.dev',
  amount: 1_000_000,
  createdAt: NOW,
};
