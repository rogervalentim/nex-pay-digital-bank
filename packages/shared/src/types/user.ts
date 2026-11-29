import type { BRAZILIAN_STATES } from '../constants';
import type { Cents, ISODateString } from './common';

export type AccountStatus = 'PENDING_KYC' | 'APPROVED' | 'REJECTED';

export type BrazilianState = (typeof BRAZILIAN_STATES)[number];

export interface Address {
  /** Somente dígitos (8). */
  cep: string;
  street: string;
  number: string;
  neighborhood: string;
  city: string;
  state: BrazilianState;
}

export interface UserAccount {
  uid: string;
  fullName: string;
  /** Somente dígitos (11). */
  cpf: string;
  email: string;
  /** Somente dígitos, com DDD (10 ou 11). */
  phone: string;
  address: Address;
  kycDocumentUrl?: string;
  accountStatus: AccountStatus;
  rejectionReason?: string;
  /** Saldo em centavos. */
  balance: Cents;
  /**
   * Último lançamento de crédito consignado aplicado ao saldo. Permite às regras
   * do Firestore exigir que todo aumento de saldo corresponda a um lançamento novo.
   */
  lastCreditTransactionId?: string;
  /**
   * Último Pix enviado debitado do saldo. Permite às regras do Firestore exigir que
   * toda redução de saldo corresponda a um lançamento PIX_OUT novo.
   */
  lastDebitTransactionId?: string;
  /** Renda/benefício declarado em centavos. */
  monthlyIncome: Cents;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}
