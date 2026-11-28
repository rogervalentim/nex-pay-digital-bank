import type { CONSIGNADO_ALLOWED_INSTALLMENTS } from '../constants';
import type { Cents, ISODateString } from './common';

export type LoanStatus = 'UNDER_REVIEW' | 'APPROVED' | 'REJECTED';

/** Prazos aceitos: 12, 24, 36, 48, 60 ou 72 meses. */
export type ConsignadoInstallments = (typeof CONSIGNADO_ALLOWED_INSTALLMENTS)[number];

export interface ConsignadoRequest {
  id: string;
  accountId: string;
  userName: string;
  userCpf: string;
  requestedAmount: Cents;
  installments: ConsignadoInstallments;
  monthlyInstallmentAmount: Cents;
  /** Taxa decimal mensal (ex: 0.018 = 1,8% a.m.). */
  interestRateMonthly: number;
  status: LoanStatus;
  /** Identificador do analista responsável. */
  reviewedBy?: string;
  reviewNotes?: string;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

/** Linha da tabela de amortização (Tabela Price). */
export interface AmortizationRow {
  /** Número da parcela (1..n). */
  number: number;
  installment: Cents;
  interest: Cents;
  amortization: Cents;
  /** Saldo devedor após o pagamento desta parcela. */
  remainingBalance: Cents;
}

/** Resultado completo de uma simulação de consignado. */
export interface ConsignadoSimulation {
  requestedAmount: Cents;
  installments: ConsignadoInstallments;
  interestRateMonthly: number;
  monthlyInstallmentAmount: Cents;
  totalPayable: Cents;
  totalInterest: Cents;
  /** Parcela máxima permitida (35% da renda) já descontada a margem comprometida. */
  availableMargin: Cents;
  /** Fração da margem disponível consumida pela nova parcela (0..∞). */
  marginUsageRatio: number;
  isWithinMargin: boolean;
  /** Maior valor contratável com esta taxa/prazo sem exceder a margem. */
  maxLoanAmount: Cents;
}
