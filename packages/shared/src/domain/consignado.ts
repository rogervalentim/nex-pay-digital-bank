import {
  CONSIGNADO_ALLOWED_INSTALLMENTS,
  CONSIGNADO_MAX_MARGIN_PERCENT,
  CONSIGNADO_MIN_AMOUNT_CENTS,
} from '../constants';
import type { Cents, Result } from '../types/common';
import type {
  AmortizationRow,
  ConsignadoInstallments,
  ConsignadoSimulation,
} from '../types/consignado';
import { assertCents, formatBRL, isValidCents } from './currency';

/**
 * Motor puro de crédito consignado: margem consignável (35%) e Tabela Price.
 *
 * Convenções:
 * - Valores em centavos inteiros; taxas como decimal mensal (0.018 = 1,8% a.m.).
 * - A parcela Price é arredondada para o centavo mais próximo (half-up).
 * - Na tabela de amortização a última parcela absorve o resíduo de arredondamento,
 *   zerando exatamente o saldo devedor.
 */

// ─────────────────────────── Guardas ────────────────────────────

export function isAllowedInstallments(value: number): value is ConsignadoInstallments {
  return (CONSIGNADO_ALLOWED_INSTALLMENTS as readonly number[]).includes(value);
}

export function isValidMonthlyRate(rate: number): boolean {
  return Number.isFinite(rate) && rate >= 0 && rate < 1;
}

function assertRate(rate: number): void {
  if (!isValidMonthlyRate(rate)) {
    throw new RangeError(`Taxa mensal inválida: ${String(rate)} (esperado decimal entre 0 e 1)`);
  }
}

function assertInstallmentCount(installments: number): void {
  if (!Number.isSafeInteger(installments) || installments <= 0) {
    throw new RangeError(`Quantidade de parcelas inválida: ${String(installments)}`);
  }
}

// ─────────────────────────── Margem ─────────────────────────────

/**
 * Parcela máxima permitida: 35% da renda mensal, arredondada para baixo
 * (nunca ultrapassa o limite legal). Usa aritmética inteira para evitar erro de float.
 */
export function calculateMaxMonthlyInstallment(monthlyIncome: Cents): Cents {
  assertCents(monthlyIncome, 'monthlyIncome');
  if (monthlyIncome <= 0) return 0;
  return Math.floor((monthlyIncome * CONSIGNADO_MAX_MARGIN_PERCENT) / 100);
}

/**
 * Margem disponível = parcela máxima − parcelas de consignados já ativos.
 * Nunca negativa.
 */
export function calculateAvailableMargin(
  monthlyIncome: Cents,
  committedInstallments: Cents = 0,
): Cents {
  assertCents(committedInstallments, 'committedInstallments');
  // Valor negativo inflaria a margem acima do teto legal de 35%.
  if (committedInstallments < 0) {
    throw new RangeError('committedInstallments não pode ser negativo');
  }
  return Math.max(0, calculateMaxMonthlyInstallment(monthlyIncome) - committedInstallments);
}

// ───────────────────────── Tabela Price ─────────────────────────

/**
 * Parcela fixa pelo Sistema Francês (Tabela Price):
 *   PMT = PV · i · (1 + i)^n / ((1 + i)^n − 1)
 * Com taxa zero, PMT = PV / n.
 */
export function calculatePriceInstallment(
  principal: Cents,
  monthlyRate: number,
  installments: number,
): Cents {
  assertCents(principal, 'principal');
  assertRate(monthlyRate);
  assertInstallmentCount(installments);
  if (principal <= 0) return 0;

  if (monthlyRate === 0) return Math.round(principal / installments);

  const factor = Math.pow(1 + monthlyRate, installments);
  return Math.round((principal * monthlyRate * factor) / (factor - 1));
}

/**
 * Valor presente máximo financiável para uma parcela-alvo (inverso da Price):
 *   PV = PMT · ((1 + i)^n − 1) / (i · (1 + i)^n)
 * Arredondado para baixo para garantir que a parcela resultante não exceda a margem.
 */
export function calculatePresentValue(
  installmentAmount: Cents,
  monthlyRate: number,
  installments: number,
): Cents {
  assertCents(installmentAmount, 'installmentAmount');
  assertRate(monthlyRate);
  assertInstallmentCount(installments);
  if (installmentAmount <= 0) return 0;

  if (monthlyRate === 0) return installmentAmount * installments;

  const factor = Math.pow(1 + monthlyRate, installments);
  return Math.floor((installmentAmount * (factor - 1)) / (monthlyRate * factor));
}

/** Maior valor contratável sem exceder a margem disponível. */
export function calculateMaxLoanAmount(
  monthlyIncome: Cents,
  monthlyRate: number,
  installments: number,
  committedInstallments: Cents = 0,
): Cents {
  const margin = calculateAvailableMargin(monthlyIncome, committedInstallments);
  return calculatePresentValue(margin, monthlyRate, installments);
}

/** Tabela de amortização completa (juros, amortização e saldo devedor por parcela). */
export function buildAmortizationSchedule(
  principal: Cents,
  monthlyRate: number,
  installments: number,
): AmortizationRow[] {
  const installment = calculatePriceInstallment(principal, monthlyRate, installments);
  const rows: AmortizationRow[] = [];
  let balance = principal;

  for (let number = 1; number <= installments; number++) {
    const interest = Math.round(balance * monthlyRate);
    const isLast = number === installments;
    const amortization = isLast ? balance : Math.min(installment - interest, balance);
    balance -= amortization;
    rows.push({
      number,
      installment: interest + amortization,
      interest,
      amortization,
      remainingBalance: balance,
    });
  }

  return rows;
}

// ─────────────────────────── Simulação ──────────────────────────

export interface ConsignadoSimulationInput {
  requestedAmount: Cents;
  installments: ConsignadoInstallments;
  interestRateMonthly: number;
  monthlyIncome: Cents;
  /** Soma das parcelas de consignados já ativos (comprometimento prévio). */
  committedInstallments?: Cents;
}

/**
 * Simula uma proposta. Não rejeita propostas fora da margem: retorna `isWithinMargin`
 * para que a UI possa exibir o motivo. Use `validateConsignadoProposal` para decidir.
 */
export function simulateConsignado(input: ConsignadoSimulationInput): ConsignadoSimulation {
  const { requestedAmount, installments, interestRateMonthly, monthlyIncome } = input;
  const committed = input.committedInstallments ?? 0;

  const monthlyInstallmentAmount = calculatePriceInstallment(
    requestedAmount,
    interestRateMonthly,
    installments,
  );
  const schedule = buildAmortizationSchedule(requestedAmount, interestRateMonthly, installments);
  const totalPayable = schedule.reduce((acc, row) => acc + row.installment, 0);
  const availableMargin = calculateAvailableMargin(monthlyIncome, committed);

  return {
    requestedAmount,
    installments,
    interestRateMonthly,
    monthlyInstallmentAmount,
    totalPayable,
    totalInterest: totalPayable - requestedAmount,
    availableMargin,
    marginUsageRatio:
      availableMargin > 0
        ? monthlyInstallmentAmount / availableMargin
        : monthlyInstallmentAmount > 0
          ? Number.POSITIVE_INFINITY
          : 0,
    isWithinMargin: monthlyInstallmentAmount <= availableMargin,
    maxLoanAmount: calculatePresentValue(availableMargin, interestRateMonthly, installments),
  };
}

// ─────────────────────────── Validação ──────────────────────────

export type ConsignadoErrorCode =
  | 'INVALID_INCOME'
  | 'INVALID_AMOUNT'
  | 'AMOUNT_BELOW_MINIMUM'
  | 'INVALID_INSTALLMENTS'
  | 'INVALID_RATE'
  | 'NO_MARGIN_AVAILABLE'
  | 'MARGIN_EXCEEDED';

export interface ConsignadoProposalInput {
  requestedAmount: number;
  installments: number;
  interestRateMonthly: number;
  monthlyIncome: number;
  committedInstallments?: number;
}

/**
 * Valida uma proposta de consignado aplicando todas as regras de negócio:
 * renda e valor em centavos, valor mínimo, prazo permitido, taxa válida e
 * parcela Price ≤ 35% da renda (descontada a margem já comprometida).
 */
export function validateConsignadoProposal(
  input: ConsignadoProposalInput,
): Result<ConsignadoSimulation, ConsignadoErrorCode> {
  const committed = input.committedInstallments ?? 0;

  if (!isValidCents(input.monthlyIncome) || input.monthlyIncome <= 0) {
    return { ok: false, error: 'INVALID_INCOME', message: 'Renda mensal inválida.' };
  }
  if (!isValidCents(committed) || committed < 0) {
    return { ok: false, error: 'INVALID_INCOME', message: 'Margem comprometida inválida.' };
  }
  if (!isValidCents(input.requestedAmount) || input.requestedAmount <= 0) {
    return { ok: false, error: 'INVALID_AMOUNT', message: 'Informe um valor maior que zero.' };
  }
  if (input.requestedAmount < CONSIGNADO_MIN_AMOUNT_CENTS) {
    return {
      ok: false,
      error: 'AMOUNT_BELOW_MINIMUM',
      message: `O valor mínimo para contratação é ${formatBRL(CONSIGNADO_MIN_AMOUNT_CENTS)}.`,
    };
  }
  if (!isAllowedInstallments(input.installments)) {
    return {
      ok: false,
      error: 'INVALID_INSTALLMENTS',
      message: `Prazo inválido. Opções: ${CONSIGNADO_ALLOWED_INSTALLMENTS.join(', ')} meses.`,
    };
  }
  if (!isValidMonthlyRate(input.interestRateMonthly)) {
    return { ok: false, error: 'INVALID_RATE', message: 'Taxa de juros inválida.' };
  }

  const simulation = simulateConsignado({
    requestedAmount: input.requestedAmount,
    installments: input.installments,
    interestRateMonthly: input.interestRateMonthly,
    monthlyIncome: input.monthlyIncome,
    committedInstallments: committed,
  });

  if (simulation.availableMargin === 0) {
    return {
      ok: false,
      error: 'NO_MARGIN_AVAILABLE',
      message: 'Não há margem consignável disponível.',
    };
  }
  if (!simulation.isWithinMargin) {
    return {
      ok: false,
      error: 'MARGIN_EXCEEDED',
      message:
        `A parcela de ${formatBRL(simulation.monthlyInstallmentAmount)} excede a margem ` +
        `disponível de ${formatBRL(simulation.availableMargin)}. ` +
        `Valor máximo neste prazo: ${formatBRL(simulation.maxLoanAmount)}.`,
    };
  }

  return { ok: true, value: simulation };
}
