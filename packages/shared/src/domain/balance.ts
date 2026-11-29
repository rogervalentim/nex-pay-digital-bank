import type { Cents } from '../types/common';
import type { Transaction, TransactionType } from '../types/transaction';
import { assertCents } from './currency';

/**
 * Regras puras de saldo/extrato. `Transaction.amount` é sempre absoluto;
 * o sinal do lançamento é determinado pelo tipo.
 */

const TRANSACTION_DIRECTION: Readonly<Record<TransactionType, 1 | -1>> = {
  PIX_IN: 1,
  PIX_OUT: -1,
  CONSIGNADO_CREDIT: 1,
  KYC_BONUS: 1,
};

export function isCreditTransaction(type: TransactionType): boolean {
  return TRANSACTION_DIRECTION[type] === 1;
}

/** Valor com sinal (positivo = crédito, negativo = débito). */
export function signedAmount(transaction: Pick<Transaction, 'type' | 'amount'>): Cents {
  assertCents(transaction.amount, 'amount');
  return transaction.amount * TRANSACTION_DIRECTION[transaction.type];
}

/** Aplica um lançamento ao saldo. Lança `RangeError` se o resultado for negativo. */
export function applyTransaction(
  balance: Cents,
  transaction: Pick<Transaction, 'type' | 'amount'>,
): Cents {
  assertCents(balance, 'balance');
  const next = balance + signedAmount(transaction);
  if (next < 0) throw new RangeError('Saldo insuficiente: o lançamento deixaria o saldo negativo');
  return next;
}

/** Recalcula o saldo a partir do extrato completo (útil para auditoria/reconciliação). */
export function computeBalance(
  transactions: readonly Pick<Transaction, 'type' | 'amount'>[],
  openingBalance: Cents = 0,
): Cents {
  return transactions.reduce<Cents>((acc, tx) => acc + signedAmount(tx), openingBalance);
}
