import type { Cents, Result } from '../types/common';
import type { ConsignadoRequest, ConsignadoSimulation } from '../types/consignado';
import type { UserAccount } from '../types/user';
import { validateConsignadoProposal, type ConsignadoErrorCode } from './consignado';

/**
 * Regras puras de decisão do backoffice (KYC e mesa de crédito).
 * São executadas dentro das transações do Firestore, sobre os documentos relidos,
 * para que a decisão nunca se baseie em dados desatualizados da tela.
 */

// ───────────────────────────── KYC ─────────────────────────────

export type KycReviewErrorCode = 'NOT_PENDING_KYC' | 'MISSING_DOCUMENT';

/** Verifica se a conta pode ser reprovada (basta estar pendente). */
export function checkKycReviewable(
  account: Pick<UserAccount, 'accountStatus'>,
): Result<true, 'NOT_PENDING_KYC'> {
  if (account.accountStatus !== 'PENDING_KYC') {
    return {
      ok: false,
      error: 'NOT_PENDING_KYC',
      message: 'Esta conta já foi analisada por outro analista.',
    };
  }
  return { ok: true, value: true };
}

/** Verifica se a conta pode ser aprovada: pendente e com documento KYC enviado. */
export function checkKycApprovable(
  account: Pick<UserAccount, 'accountStatus' | 'kycDocumentUrl'>,
): Result<true, KycReviewErrorCode> {
  const reviewable = checkKycReviewable(account);
  if (!reviewable.ok) return reviewable;
  if (!account.kycDocumentUrl) {
    return {
      ok: false,
      error: 'MISSING_DOCUMENT',
      message: 'O cliente ainda não enviou o documento de identificação.',
    };
  }
  return { ok: true, value: true };
}

// ─────────────────────── Mesa de crédito ───────────────────────

/**
 * Soma das parcelas de consignados já aprovados da conta (margem comprometida).
 * `excludeId` evita contar a própria proposta em análise.
 */
export function sumCommittedInstallments(
  requests: readonly Pick<
    ConsignadoRequest,
    'id' | 'accountId' | 'status' | 'monthlyInstallmentAmount'
  >[],
  accountId: string,
  excludeId?: string,
): Cents {
  return requests
    .filter((r) => r.accountId === accountId && r.status === 'APPROVED' && r.id !== excludeId)
    .reduce((acc, r) => acc + r.monthlyInstallmentAmount, 0);
}

export type CreditReviewErrorCode =
  | 'NOT_UNDER_REVIEW'
  | 'ACCOUNT_MISMATCH'
  | 'ACCOUNT_NOT_APPROVED'
  | 'INSTALLMENT_MISMATCH'
  | ConsignadoErrorCode;

export interface CreditReviewInput {
  request: ConsignadoRequest;
  account: Pick<UserAccount, 'uid' | 'accountStatus' | 'monthlyIncome'>;
  committedInstallments: Cents;
}

/** Verifica se a proposta pode ser reprovada (apenas o status importa). */
export function checkConsignadoRejectable(
  request: Pick<ConsignadoRequest, 'status'>,
): Result<true, 'NOT_UNDER_REVIEW'> {
  if (request.status !== 'UNDER_REVIEW') {
    return {
      ok: false,
      error: 'NOT_UNDER_REVIEW',
      message: 'Esta proposta já foi analisada por outro analista.',
    };
  }
  return { ok: true, value: true };
}

/**
 * Verifica se a proposta pode ser aprovada: status, titularidade, conta liberada,
 * parcela gravada igual à recalculada pela Tabela Price (não confia no cliente)
 * e margem consignável de 35% considerando consignados já aprovados.
 */
export function checkConsignadoApprovable(
  input: CreditReviewInput,
): Result<ConsignadoSimulation, CreditReviewErrorCode> {
  const { request, account, committedInstallments } = input;

  const rejectable = checkConsignadoRejectable(request);
  if (!rejectable.ok) return rejectable;

  if (request.accountId !== account.uid) {
    return {
      ok: false,
      error: 'ACCOUNT_MISMATCH',
      message: 'A proposta não pertence a esta conta.',
    };
  }
  if (account.accountStatus !== 'APPROVED') {
    return {
      ok: false,
      error: 'ACCOUNT_NOT_APPROVED',
      message: 'A conta do cliente ainda não foi aprovada no KYC.',
    };
  }

  const validation = validateConsignadoProposal({
    requestedAmount: request.requestedAmount,
    installments: request.installments,
    interestRateMonthly: request.interestRateMonthly,
    monthlyIncome: account.monthlyIncome,
    committedInstallments,
  });
  if (!validation.ok) return validation;

  if (validation.value.monthlyInstallmentAmount !== request.monthlyInstallmentAmount) {
    return {
      ok: false,
      error: 'INSTALLMENT_MISMATCH',
      message: 'A parcela informada na proposta diverge do cálculo pela Tabela Price.',
    };
  }

  return validation;
}
