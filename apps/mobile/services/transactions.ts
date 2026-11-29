import {
  formatPixKey,
  PIX_KEY_TYPE_LABELS,
  validatePixTransfer,
  type PixTransferFormData,
  type Transaction,
  type UserAccount,
} from '@nexpay/shared';
import {
  collection,
  doc,
  getDoc,
  limit,
  orderBy,
  query,
  runTransaction,
  where,
  type Firestore,
} from 'firebase/firestore';

import type { LiveSource } from '@/hooks/use-live-query';
import { DomainError } from '@/lib/errors';

import { COLLECTIONS, parseTransaction, parseUser } from './collections';

export const STATEMENT_LIMIT = 200;
export const PIX_TRANSACTION_PREFIX = 'pix-';

/** Extrato em tempo real, do lançamento mais recente para o mais antigo. */
export function statementSource(uid: string): LiveSource<Transaction> {
  return {
    query: (db) =>
      query(
        collection(db, COLLECTIONS.transactions),
        where('accountId', '==', uid),
        orderBy('createdAt', 'desc'),
        limit(STATEMENT_LIMIT),
      ),
    parse: parseTransaction,
  };
}

/** Chaves Pix do próprio titular: bloqueiam autotransferência. */
export function ownPixKeys(account: Pick<UserAccount, 'cpf' | 'email' | 'phone'>): string[] {
  return [account.cpf, account.email, `+55${account.phone}`];
}

/**
 * Envia um Pix em transação atômica: relê o saldo, revalida com `validatePixTransfer`
 * e grava o lançamento `PIX_OUT` junto do débito. As regras do Firestore exigem que o
 * débito seja exatamente o valor de um lançamento novo e que o saldo não fique negativo.
 */
export async function sendPix(
  db: Firestore,
  uid: string,
  form: PixTransferFormData,
): Promise<Transaction> {
  const userRef = doc(db, COLLECTIONS.users, uid);
  // Prefixo exigido por firestore.rules: separa os Pix dos IDs reservados do backoffice.
  const transactionRef = doc(
    db,
    COLLECTIONS.transactions,
    `${PIX_TRANSACTION_PREFIX}${doc(collection(db, COLLECTIONS.transactions)).id}`,
  );

  return runTransaction(db, async (tx) => {
    const snapshot = await tx.get(userRef);
    const account = snapshot.exists() ? parseUser(snapshot) : null;
    if (!account) throw new DomainError('Não foi possível carregar sua conta.');

    const check = validatePixTransfer({
      balance: account.balance,
      amount: form.amount,
      pixKey: form.pixKey.value,
      accountStatus: account.accountStatus,
      ownPixKeys: ownPixKeys(account),
    });
    if (!check.ok) throw new DomainError(check.message);

    const now = new Date().toISOString();
    const transaction: Transaction = {
      id: transactionRef.id,
      accountId: uid,
      type: 'PIX_OUT',
      amount: check.value.amount,
      description:
        form.description ||
        `Pix para ${PIX_KEY_TYPE_LABELS[check.value.pixKey.type]} ${formatPixKey(check.value.pixKey, { masked: true })}`,
      pixKey: check.value.pixKey.value,
      createdAt: now,
    };

    tx.set(transactionRef, transaction);
    tx.update(userRef, {
      balance: check.value.balanceAfter,
      lastDebitTransactionId: transaction.id,
      updatedAt: now,
    });
    return transaction;
  });
}

/** Lê um lançamento do próprio titular (comprovante). */
export async function fetchTransaction(db: Firestore, id: string): Promise<Transaction | null> {
  const snapshot = await getDoc(doc(db, COLLECTIONS.transactions, id));
  return snapshot.exists() ? parseTransaction(snapshot) : null;
}
