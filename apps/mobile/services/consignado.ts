import {
  CONSIGNADO_DEFAULT_MONTHLY_RATE,
  sumCommittedInstallments,
  validateConsignadoProposal,
  type ConsignadoProposalFormData,
  type ConsignadoRequest,
  type UserAccount,
} from '@nexpay/shared';
import { collection, doc, orderBy, query, setDoc, where, type Firestore } from 'firebase/firestore';

import type { LiveSource } from '@/hooks/use-live-query';
import { DomainError } from '@/lib/errors';

import { COLLECTIONS, parseConsignadoRequest } from './collections';

/** Propostas do titular em tempo real, das mais recentes para as mais antigas. */
export function myProposalsSource(uid: string): LiveSource<ConsignadoRequest> {
  return {
    query: (db) =>
      query(
        collection(db, COLLECTIONS.consignadoRequests),
        where('accountId', '==', uid),
        orderBy('createdAt', 'desc'),
      ),
    parse: parseConsignadoRequest,
  };
}

/** Margem já comprometida por consignados aprovados do titular. */
export function committedInstallmentsOf(
  account: Pick<UserAccount, 'uid'>,
  proposals: readonly ConsignadoRequest[],
): number {
  return sumCommittedInstallments(proposals, account.uid);
}

/**
 * Envia uma proposta para análise. A parcela é recalculada aqui com o motor
 * compartilhado e novamente pelo backoffice na aprovação.
 */
export async function submitProposal(
  db: Firestore,
  account: UserAccount,
  form: ConsignadoProposalFormData,
  proposals: readonly ConsignadoRequest[],
): Promise<ConsignadoRequest> {
  if (proposals.some((p) => p.status === 'UNDER_REVIEW')) {
    throw new DomainError('Você já tem uma proposta em análise. Aguarde a decisão.');
  }
  if (account.accountStatus !== 'APPROVED') {
    throw new DomainError('Sua conta ainda não está liberada para crédito.');
  }

  const check = validateConsignadoProposal({
    requestedAmount: form.requestedAmount,
    installments: form.installments,
    interestRateMonthly: CONSIGNADO_DEFAULT_MONTHLY_RATE,
    monthlyIncome: account.monthlyIncome,
    committedInstallments: committedInstallmentsOf(account, proposals),
  });
  if (!check.ok) throw new DomainError(check.message);

  const ref = doc(collection(db, COLLECTIONS.consignadoRequests));
  const now = new Date().toISOString();
  const request: ConsignadoRequest = {
    id: ref.id,
    accountId: account.uid,
    userName: account.fullName,
    userCpf: account.cpf,
    requestedAmount: check.value.requestedAmount,
    installments: check.value.installments,
    monthlyInstallmentAmount: check.value.monthlyInstallmentAmount,
    interestRateMonthly: CONSIGNADO_DEFAULT_MONTHLY_RATE,
    status: 'UNDER_REVIEW',
    createdAt: now,
    updatedAt: now,
  };
  await setDoc(ref, request);
  return request;
}
