import { describe, expect, it } from '@jest/globals';

import { CONSIGNADO_ALLOWED_INSTALLMENTS, CONSIGNADO_MIN_AMOUNT_CENTS } from '../constants';
import {
  buildAmortizationSchedule,
  calculateAvailableMargin,
  calculateMaxLoanAmount,
  calculateMaxMonthlyInstallment,
  calculatePresentValue,
  calculatePriceInstallment,
  isAllowedInstallments,
  isValidMonthlyRate,
  simulateConsignado,
  validateConsignadoProposal,
  type ConsignadoProposalInput,
} from '../domain/consignado';

const RATE = 0.018;
const INCOME = 300_000; // R$ 3.000,00 → margem de R$ 1.050,00

describe('guardas', () => {
  it('aceita somente os prazos permitidos', () => {
    for (const n of CONSIGNADO_ALLOWED_INSTALLMENTS) expect(isAllowedInstallments(n)).toBe(true);
    for (const n of [0, 6, 30, 84, 12.5]) expect(isAllowedInstallments(n)).toBe(false);
  });

  it('valida a taxa mensal como decimal em [0, 1)', () => {
    expect(isValidMonthlyRate(0)).toBe(true);
    expect(isValidMonthlyRate(0.018)).toBe(true);
    expect(isValidMonthlyRate(1)).toBe(false);
    expect(isValidMonthlyRate(-0.01)).toBe(false);
    expect(isValidMonthlyRate(Number.NaN)).toBe(false);
  });
});

describe('margem consignável (35%)', () => {
  it.each([
    [300_000, 105_000],
    [100, 35],
    [999, 349], // 349,65 → arredonda para baixo
    [3, 1],
    [1, 0],
    [0, 0],
    [-100, 0],
  ])('renda %p → parcela máxima %p', (income, expected) => {
    expect(calculateMaxMonthlyInstallment(income)).toBe(expected);
  });

  it('nunca excede 35% da renda (sem erro de ponto flutuante)', () => {
    for (let income = 1; income <= 5_000; income += 7) {
      expect(calculateMaxMonthlyInstallment(income) * 100).toBeLessThanOrEqual(income * 35);
    }
  });

  it('rejeita renda não inteira', () => {
    expect(() => calculateMaxMonthlyInstallment(1000.5)).toThrow(RangeError);
  });

  it('desconta parcelas já comprometidas, sem ficar negativa', () => {
    expect(calculateAvailableMargin(INCOME)).toBe(105_000);
    expect(calculateAvailableMargin(INCOME, 50_000)).toBe(55_000);
    expect(calculateAvailableMargin(INCOME, 105_000)).toBe(0);
    expect(calculateAvailableMargin(INCOME, 200_000)).toBe(0);
    expect(() => calculateAvailableMargin(INCOME, 0.5)).toThrow(RangeError);
  });

  it('não permite inflar a margem com parcela comprometida negativa', () => {
    expect(() => calculateAvailableMargin(INCOME, -50_000)).toThrow(RangeError);
    expect(() => calculateMaxLoanAmount(INCOME, RATE, 24, -50_000)).toThrow(RangeError);
    expect(() =>
      simulateConsignado({
        requestedAmount: 1_000_000,
        installments: 24,
        interestRateMonthly: RATE,
        monthlyIncome: INCOME,
        committedInstallments: -50_000,
      }),
    ).toThrow(RangeError);
  });
});

describe('Tabela Price', () => {
  it.each([
    // [principal, taxa, prazo, parcela esperada]
    [100_000, 0.01, 12, 8_885], // R$ 1.000 a 1% a.m. em 12x = R$ 88,85
    [1_000_000, 0.018, 24, 51_681], // R$ 10.000 a 1,8% a.m. em 24x = R$ 516,81
    [120_000, 0, 12, 10_000], // taxa zero: divisão simples
    [0, 0.018, 24, 0],
  ])('PV=%p i=%p n=%p → PMT=%p', (principal, rate, n, expected) => {
    expect(calculatePriceInstallment(principal, rate, n)).toBe(expected);
  });

  it.each([
    ['principal fracionado', 1.5, RATE, 12],
    ['taxa negativa', 100_000, -0.01, 12],
    ['taxa >= 100%', 100_000, 1, 12],
    ['prazo zero', 100_000, RATE, 0],
    ['prazo fracionado', 100_000, RATE, 12.5],
  ])('lança RangeError para %s', (_, principal, rate, n) => {
    expect(() => calculatePriceInstallment(principal, rate, n)).toThrow(RangeError);
  });

  it('valor presente é o inverso da Price e nunca gera parcela acima do alvo', () => {
    for (const n of CONSIGNADO_ALLOWED_INSTALLMENTS) {
      for (const target of [1_000, 35_000, 105_000, 999_999]) {
        const pv = calculatePresentValue(target, RATE, n);
        expect(calculatePriceInstallment(pv, RATE, n)).toBeLessThanOrEqual(target);
        // +R$ 1,00 já ultrapassa o alvo: o PV é o máximo (com folga de arredondamento).
        expect(calculatePriceInstallment(pv + 100, RATE, n)).toBeGreaterThan(target);
      }
    }
  });

  it('valor presente com taxa zero e parcela zero', () => {
    expect(calculatePresentValue(10_000, 0, 12)).toBe(120_000);
    expect(calculatePresentValue(0, RATE, 12)).toBe(0);
    expect(() => calculatePresentValue(1.5, RATE, 12)).toThrow(RangeError);
  });

  it('calcula o valor máximo contratável a partir da renda', () => {
    const max = calculateMaxLoanAmount(INCOME, RATE, 24);
    expect(calculatePriceInstallment(max, RATE, 24)).toBeLessThanOrEqual(105_000);
    expect(calculateMaxLoanAmount(INCOME, RATE, 24, 105_000)).toBe(0);
  });
});

describe('buildAmortizationSchedule', () => {
  it.each([
    [1_000_000, RATE, 24],
    [100_000, 0.01, 12],
    [5_000_000, 0.0199, 72],
    [100_000, 0, 12],
  ])('PV=%p i=%p n=%p zera o saldo e amortiza exatamente o principal', (principal, rate, n) => {
    const schedule = buildAmortizationSchedule(principal, rate, n);
    const pmt = calculatePriceInstallment(principal, rate, n);

    expect(schedule).toHaveLength(n);
    expect(schedule.at(-1)?.remainingBalance).toBe(0);
    expect(schedule.reduce((acc, row) => acc + row.amortization, 0)).toBe(principal);

    schedule.forEach((row, index) => {
      expect(row.number).toBe(index + 1);
      expect(row.installment).toBe(row.interest + row.amortization);
      expect(Number.isSafeInteger(row.interest)).toBe(true);
      if (index < n - 1) expect(row.installment).toBe(pmt);
      if (index > 0) {
        expect(row.remainingBalance).toBeLessThan(schedule[index - 1]?.remainingBalance ?? 0);
      }
    });

    // Resíduo de arredondamento absorvido pela última parcela é pequeno.
    expect(Math.abs((schedule.at(-1)?.installment ?? 0) - pmt)).toBeLessThanOrEqual(n);
  });

  it('juros decrescem e amortização cresce ao longo do contrato', () => {
    const schedule = buildAmortizationSchedule(1_000_000, RATE, 24);
    const first = schedule[0];
    const last = schedule[23];
    expect(first?.interest).toBe(18_000); // 1,8% de R$ 10.000
    expect(last && first && last.interest < first.interest).toBe(true);
    expect(last && first && last.amortization > first.amortization).toBe(true);
  });

  it('com principal zero gera parcelas zeradas', () => {
    const schedule = buildAmortizationSchedule(0, RATE, 12);
    expect(schedule.every((row) => row.installment === 0 && row.remainingBalance === 0)).toBe(true);
  });
});

describe('simulateConsignado', () => {
  it('simula proposta dentro da margem', () => {
    const sim = simulateConsignado({
      requestedAmount: 1_000_000,
      installments: 24,
      interestRateMonthly: RATE,
      monthlyIncome: INCOME,
    });

    expect(sim).toMatchObject({
      requestedAmount: 1_000_000,
      installments: 24,
      interestRateMonthly: RATE,
      monthlyInstallmentAmount: 51_681,
      availableMargin: 105_000,
      isWithinMargin: true,
    });
    expect(sim.totalPayable).toBe(
      buildAmortizationSchedule(1_000_000, RATE, 24).reduce((a, r) => a + r.installment, 0),
    );
    expect(sim.totalInterest).toBe(sim.totalPayable - 1_000_000);
    expect(sim.marginUsageRatio).toBeCloseTo(51_681 / 105_000, 10);
    expect(sim.maxLoanAmount).toBe(calculateMaxLoanAmount(INCOME, RATE, 24));
  });

  it('sinaliza proposta fora da margem sem lançar erro', () => {
    const sim = simulateConsignado({
      requestedAmount: 5_000_000,
      installments: 24,
      interestRateMonthly: RATE,
      monthlyIncome: INCOME,
    });
    expect(sim.isWithinMargin).toBe(false);
    expect(sim.marginUsageRatio).toBeGreaterThan(1);
  });

  it('considera margem já comprometida', () => {
    const sim = simulateConsignado({
      requestedAmount: 1_000_000,
      installments: 24,
      interestRateMonthly: RATE,
      monthlyIncome: INCOME,
      committedInstallments: 60_000,
    });
    expect(sim.availableMargin).toBe(45_000);
    expect(sim.isWithinMargin).toBe(false);
  });

  it('sem margem: razão infinita; sem valor e sem margem: razão zero', () => {
    const noMargin = { installments: 12, interestRateMonthly: RATE, monthlyIncome: 0 } as const;
    expect(simulateConsignado({ ...noMargin, requestedAmount: 100_000 }).marginUsageRatio).toBe(
      Number.POSITIVE_INFINITY,
    );
    expect(simulateConsignado({ ...noMargin, requestedAmount: 0 }).marginUsageRatio).toBe(0);
  });
});

describe('validateConsignadoProposal', () => {
  const base: ConsignadoProposalInput = {
    requestedAmount: 1_000_000,
    installments: 24,
    interestRateMonthly: RATE,
    monthlyIncome: INCOME,
  };

  it('aprova proposta válida e retorna a simulação', () => {
    const result = validateConsignadoProposal(base);
    expect(result.ok).toBe(true);
    expect(result.ok && result.value.monthlyInstallmentAmount).toBe(51_681);
  });

  it('aceita exatamente o valor mínimo', () => {
    expect(
      validateConsignadoProposal({ ...base, requestedAmount: CONSIGNADO_MIN_AMOUNT_CENTS }).ok,
    ).toBe(true);
  });

  it('aceita exatamente o valor máximo e rejeita R$ 1,00 acima', () => {
    const max = calculateMaxLoanAmount(INCOME, RATE, 24);
    expect(validateConsignadoProposal({ ...base, requestedAmount: max }).ok).toBe(true);
    expect(validateConsignadoProposal({ ...base, requestedAmount: max + 100 })).toMatchObject({
      ok: false,
      error: 'MARGIN_EXCEEDED',
    });
  });

  it('explica o excesso de margem em BRL', () => {
    const result = validateConsignadoProposal({ ...base, requestedAmount: 5_000_000 });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBe('MARGIN_EXCEEDED');
      expect(result.message).toContain('R$ 2.584,04');
      expect(result.message).toContain('R$ 1.050,00');
    }
  });

  it.each([
    ['renda zero', { monthlyIncome: 0 }, 'INVALID_INCOME'],
    ['renda fracionada', { monthlyIncome: 1000.5 }, 'INVALID_INCOME'],
    ['margem comprometida negativa', { committedInstallments: -1 }, 'INVALID_INCOME'],
    ['margem comprometida fracionada', { committedInstallments: 0.5 }, 'INVALID_INCOME'],
    ['valor zero', { requestedAmount: 0 }, 'INVALID_AMOUNT'],
    ['valor fracionado', { requestedAmount: 100_000.5 }, 'INVALID_AMOUNT'],
    [
      'abaixo do mínimo',
      { requestedAmount: CONSIGNADO_MIN_AMOUNT_CENTS - 1 },
      'AMOUNT_BELOW_MINIMUM',
    ],
    ['prazo não permitido', { installments: 30 }, 'INVALID_INSTALLMENTS'],
    ['taxa inválida', { interestRateMonthly: 1.2 }, 'INVALID_RATE'],
    ['margem toda comprometida', { committedInstallments: 105_000 }, 'NO_MARGIN_AVAILABLE'],
    ['renda baixa demais (margem zero)', { monthlyIncome: 2 }, 'NO_MARGIN_AVAILABLE'],
  ] as const)('rejeita: %s', (_, override, error) => {
    const result = validateConsignadoProposal({ ...base, ...override });
    expect(result).toMatchObject({ ok: false, error });
    expect(!result.ok && result.message.length > 0).toBe(true);
  });
});
