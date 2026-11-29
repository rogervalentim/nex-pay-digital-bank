import type { AuditAction } from './types/audit';
import type { LoanStatus } from './types/consignado';
import type { PixKeyType } from './types/pix';
import type { TransactionType } from './types/transaction';
import type { AccountStatus } from './types/user';

/** Rótulos pt-BR compartilhados entre Web e Mobile. */

export const ACCOUNT_STATUS_LABELS: Readonly<Record<AccountStatus, string>> = {
  PENDING_KYC: 'Em análise',
  APPROVED: 'Aprovada',
  REJECTED: 'Reprovada',
};

export const LOAN_STATUS_LABELS: Readonly<Record<LoanStatus, string>> = {
  UNDER_REVIEW: 'Em análise',
  APPROVED: 'Aprovada',
  REJECTED: 'Reprovada',
};

export const TRANSACTION_TYPE_LABELS: Readonly<Record<TransactionType, string>> = {
  PIX_IN: 'Pix recebido',
  PIX_OUT: 'Pix enviado',
  CONSIGNADO_CREDIT: 'Crédito consignado',
  KYC_BONUS: 'Bônus de abertura',
};

export const PIX_KEY_TYPE_LABELS: Readonly<Record<PixKeyType, string>> = {
  CPF: 'CPF',
  CNPJ: 'CNPJ',
  EMAIL: 'E-mail',
  PHONE: 'Celular',
  EVP: 'Chave aleatória',
};

export const AUDIT_ACTION_LABELS: Readonly<Record<AuditAction, string>> = {
  KYC_APPROVED: 'KYC aprovado',
  KYC_REJECTED: 'KYC reprovado',
  CREDIT_APPROVED: 'Crédito aprovado',
  CREDIT_REJECTED: 'Crédito reprovado',
};
