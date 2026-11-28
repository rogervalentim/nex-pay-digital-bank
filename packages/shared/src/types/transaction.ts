import type { Cents, ISODateString } from './common';

export type TransactionType = 'PIX_IN' | 'PIX_OUT' | 'CONSIGNADO_CREDIT';

export interface Transaction {
  id: string;
  accountId: string;
  type: TransactionType;
  /** Valor absoluto (sempre positivo) em centavos; o sinal é derivado de `type`. */
  amount: Cents;
  description: string;
  pixKey?: string;
  counterpartyName?: string;
  createdAt: ISODateString;
}
