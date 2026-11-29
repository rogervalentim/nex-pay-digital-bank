import {
  applyTransaction,
  checkConsignadoApprovable,
  checkConsignadoRejectable,
  sumCommittedInstallments,
  type AuditLog,
  type ConsignadoRequest,
  type Cents,
  type Transaction,
  type UserAccount,
} from '@nexpay/shared';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  runTransaction,
  where,
  type Firestore,
} from 'firebase/firestore';

import type { Analyst } from '@/components/providers/auth-provider';
import type { LiveSource } from '@/hooks/use-live-query';
import { DomainError } from '@/lib/errors';

import { COLLECTIONS, DOC_IDS, parseConsignadoRequest, parseUser } from './collections';

/** Propostas aguardando análise, das mais antigas para as mais recentes. */
export const creditQueueSource: LiveSource<ConsignadoRequest> = {
  query: (db) =>
    query(
      collection(db, COLLECTIONS.consignadoRequests),
      where('status', '==', 'UNDER_REVIEW'),
      orderBy('createdAt', 'asc'),
    ),
  parse: parseConsignadoRequest,
};

/**
 * Soma das parcelas de consignados já aprovados da conta.
 * O SDK Web não permite consultas dentro de transações, então este valor é lido
 * imediatamente antes da transação. Duas aprovações simultâneas para a mesma conta
 * poderiam, em tese, somar acima da margem; a garantia definitiva exige mover a
 * aprovação para uma Cloud Function (Admin SDK) ou um documento agregador de margem.
 */
export async function fetchCommittedInstallments(
  db: Firestore,
  accountId: string,
  excludeRequestId: string,
): Promise<Cents> {
  const snapshot = await getDocs(
    query(
      collection(db, COLLECTIONS.consignadoRequests),
      where('accountId', '==', accountId),
      where('status', '==', 'APPROVED'),
    ),
  );
  const approved = snapshot.docs
    .map((d) => parseConsignadoRequest(d))
    .filter((r): r is ConsignadoRequest => r !== null);
  return sumCommittedInstallments(approved, accountId, excludeRequestId);
}

export interface CreditReviewContext {
  account: UserAccount;
  committedInstallments: Cents;
}

/** Dados de apoio exibidos ao analista antes da decisão. */
export async function fetchCreditReviewContext(
  db: Firestore,
  accountId: string,
  requestId: string,
): Promise<CreditReviewContext> {
  const [accountSnap, committedInstallments] = await Promise.all([
    getDoc(doc(db, COLLECTIONS.users, accountId)),
    fetchCommittedInstallments(db, accountId, requestId),
  ]);
  if (!accountSnap.exists()) throw new DomainError('Conta do cliente não encontrada.');
  const account = parseUser(accountSnap);
  if (!account) throw new DomainError('Os dados da conta do cliente estão inconsistentes.');
  return { account, committedInstallments };
}

/**
 * Aprova a proposta em uma transação atômica: status `APPROVED`, incremento do saldo,
 * lançamento `CONSIGNADO_CREDIT` no extrato e registro de auditoria.
 * As regras de negócio são reavaliadas sobre os documentos relidos na transação.
 */
export async function approveConsignado(
  db: Firestore,
  requestId: string,
  analyst: Analyst,
  reviewNotes?: string,
): Promise<void> {
  const requestRef = doc(db, COLLECTIONS.consignadoRequests, requestId);
  const initial = await getDoc(requestRef);
  const initialRequest = initial.exists() ? parseConsignadoRequest(initial) : null;
  if (!initialRequest) throw new DomainError('Proposta não encontrada ou inconsistente.');

  const committedInstallments = await fetchCommittedInstallments(
    db,
    initialRequest.accountId,
    requestId,
  );

  await runTransaction(db, async (tx) => {
    const requestSnap = await tx.get(requestRef);
    const request = requestSnap.exists() ? parseConsignadoRequest(requestSnap) : null;
    if (!request) throw new DomainError('Proposta não encontrada ou inconsistente.');

    const accountRef = doc(db, COLLECTIONS.users, request.accountId);
    const accountSnap = await tx.get(accountRef);
    const account = accountSnap.exists() ? parseUser(accountSnap) : null;
    if (!account) throw new DomainError('Conta do cliente não encontrada ou inconsistente.');

    const check = checkConsignadoApprovable({ request, account, committedInstallments });
    if (!check.ok) throw new DomainError(check.message);

    const now = new Date().toISOString();
    const credit: Transaction = {
      id: DOC_IDS.consignadoTransaction(request.id),
      accountId: account.uid,
      type: 'CONSIGNADO_CREDIT',
      amount: request.requestedAmount,
      description: `Crédito consignado em ${request.installments}x`,
      createdAt: now,
    };
    const audit: AuditLog = {
      id: DOC_IDS.creditAudit(request.id),
      action: 'CREDIT_APPROVED',
      targetId: request.id,
      accountId: account.uid,
      accountName: request.userName,
      analystId: analyst.uid,
      analystLabel: analyst.label,
      amount: request.requestedAmount,
      notes: reviewNotes,
      createdAt: now,
    };

    tx.update(requestRef, {
      status: 'APPROVED',
      reviewedBy: analyst.uid,
      reviewNotes,
      updatedAt: now,
    });
    tx.update(accountRef, {
      balance: applyTransaction(account.balance, credit),
      lastCreditTransactionId: credit.id,
      updatedAt: now,
    });
    tx.set(doc(db, COLLECTIONS.transactions, credit.id), credit);
    tx.set(doc(db, COLLECTIONS.auditLogs, audit.id), audit);
  });
}

/** Reprova a proposta com justificativa obrigatória e registra a auditoria. */
export async function rejectConsignado(
  db: Firestore,
  requestId: string,
  reviewNotes: string,
  analyst: Analyst,
): Promise<void> {
  const requestRef = doc(db, COLLECTIONS.consignadoRequests, requestId);

  await runTransaction(db, async (tx) => {
    const snapshot = await tx.get(requestRef);
    const request = snapshot.exists() ? parseConsignadoRequest(snapshot) : null;
    if (!request) throw new DomainError('Proposta não encontrada ou inconsistente.');

    const check = checkConsignadoRejectable(request);
    if (!check.ok) throw new DomainError(check.message);

    const now = new Date().toISOString();
    const audit: AuditLog = {
      id: DOC_IDS.creditAudit(request.id),
      action: 'CREDIT_REJECTED',
      targetId: request.id,
      accountId: request.accountId,
      accountName: request.userName,
      analystId: analyst.uid,
      analystLabel: analyst.label,
      notes: reviewNotes,
      createdAt: now,
    };

    tx.update(requestRef, {
      status: 'REJECTED',
      reviewedBy: analyst.uid,
      reviewNotes,
      updatedAt: now,
    });
    tx.set(doc(db, COLLECTIONS.auditLogs, audit.id), audit);
  });
}
