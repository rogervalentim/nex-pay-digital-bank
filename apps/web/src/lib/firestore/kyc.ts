import {
  applyTransaction,
  checkKycApprovable,
  checkKycReviewable,
  KYC_APPROVAL_BONUS_CENTS,
  type AuditLog,
  type Transaction,
  type UserAccount,
} from '@nexpay/shared';
import {
  collection,
  doc,
  orderBy,
  query,
  runTransaction,
  where,
  type Firestore,
} from 'firebase/firestore';

import type { Analyst } from '@/components/providers/auth-provider';
import type { LiveSource } from '@/hooks/use-live-query';
import { DomainError } from '@/lib/errors';

import { COLLECTIONS, DOC_IDS, parseUser } from './collections';

/** Fila de abertura de conta: mais antigas primeiro (FIFO). */
export const pendingKycSource: LiveSource<UserAccount> = {
  query: (db) =>
    query(
      collection(db, COLLECTIONS.users),
      where('accountStatus', '==', 'PENDING_KYC'),
      orderBy('createdAt', 'asc'),
    ),
  parse: parseUser,
};

async function readPendingAccount(
  db: Firestore,
  uid: string,
  tx: Parameters<Parameters<typeof runTransaction>[1]>[0],
) {
  const ref = doc(db, COLLECTIONS.users, uid);
  const snapshot = await tx.get(ref);
  if (!snapshot.exists()) throw new DomainError('Conta não encontrada.');
  const account = parseUser(snapshot);
  if (!account) throw new DomainError('Os dados desta conta estão inconsistentes.');
  return { ref, account };
}

/**
 * Aprova o KYC de forma atômica: libera a conta, credita o bônus de abertura,
 * gera o lançamento `KYC_BONUS` no extrato e registra a auditoria.
 */
export async function approveKyc(db: Firestore, uid: string, analyst: Analyst): Promise<void> {
  await runTransaction(db, async (tx) => {
    const { ref, account } = await readPendingAccount(db, uid, tx);

    const check = checkKycApprovable(account);
    if (!check.ok) throw new DomainError(check.message);

    const now = new Date().toISOString();
    const bonus: Transaction = {
      id: DOC_IDS.kycBonusTransaction(uid),
      accountId: uid,
      type: 'KYC_BONUS',
      amount: KYC_APPROVAL_BONUS_CENTS,
      description: 'Bônus de abertura de conta',
      createdAt: now,
    };
    const audit: AuditLog = {
      id: DOC_IDS.kycAudit(uid),
      action: 'KYC_APPROVED',
      targetId: uid,
      accountId: uid,
      accountName: account.fullName,
      analystId: analyst.uid,
      analystLabel: analyst.label,
      amount: KYC_APPROVAL_BONUS_CENTS,
      createdAt: now,
    };

    tx.update(ref, {
      accountStatus: 'APPROVED',
      balance: applyTransaction(account.balance, bonus),
      updatedAt: now,
    });
    tx.set(doc(db, COLLECTIONS.transactions, bonus.id), bonus);
    tx.set(doc(db, COLLECTIONS.auditLogs, audit.id), audit);
  });
}

/** Reprova o KYC registrando o motivo obrigatório e a auditoria. */
export async function rejectKyc(
  db: Firestore,
  uid: string,
  rejectionReason: string,
  analyst: Analyst,
): Promise<void> {
  await runTransaction(db, async (tx) => {
    const { ref, account } = await readPendingAccount(db, uid, tx);

    const check = checkKycReviewable(account);
    if (!check.ok) throw new DomainError(check.message);

    const now = new Date().toISOString();
    const audit: AuditLog = {
      id: DOC_IDS.kycAudit(uid),
      action: 'KYC_REJECTED',
      targetId: uid,
      accountId: uid,
      accountName: account.fullName,
      analystId: analyst.uid,
      analystLabel: analyst.label,
      notes: rejectionReason,
      createdAt: now,
    };

    tx.update(ref, { accountStatus: 'REJECTED', rejectionReason, updatedAt: now });
    tx.set(doc(db, COLLECTIONS.auditLogs, audit.id), audit);
  });
}
