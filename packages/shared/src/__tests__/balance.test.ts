import { describe, expect, it } from '@jest/globals';

import {
  applyTransaction,
  computeBalance,
  isCreditTransaction,
  signedAmount,
} from '../domain/balance';

describe('balance', () => {
  it('classifica créditos e débitos pelo tipo', () => {
    expect(isCreditTransaction('PIX_IN')).toBe(true);
    expect(isCreditTransaction('CONSIGNADO_CREDIT')).toBe(true);
    expect(isCreditTransaction('PIX_OUT')).toBe(false);
  });

  it('aplica o sinal conforme o tipo', () => {
    expect(signedAmount({ type: 'PIX_IN', amount: 500 })).toBe(500);
    expect(signedAmount({ type: 'CONSIGNADO_CREDIT', amount: 500 })).toBe(500);
    expect(signedAmount({ type: 'PIX_OUT', amount: 500 })).toBe(-500);
  });

  it('rejeita valores não inteiros', () => {
    expect(() => signedAmount({ type: 'PIX_IN', amount: 1.5 })).toThrow(RangeError);
  });

  it('aplica lançamentos ao saldo', () => {
    expect(applyTransaction(1_000, { type: 'PIX_IN', amount: 250 })).toBe(1_250);
    expect(applyTransaction(1_000, { type: 'PIX_OUT', amount: 1_000 })).toBe(0);
  });

  it('impede saldo negativo', () => {
    expect(() => applyTransaction(100, { type: 'PIX_OUT', amount: 101 })).toThrow(
      /Saldo insuficiente/,
    );
  });

  it('rejeita saldo não inteiro', () => {
    expect(() => applyTransaction(10.5, { type: 'PIX_IN', amount: 1 })).toThrow(RangeError);
  });

  it('recalcula o saldo a partir do extrato', () => {
    const extrato = [
      { type: 'CONSIGNADO_CREDIT', amount: 1_000_000 },
      { type: 'PIX_IN', amount: 10_000 },
      { type: 'PIX_OUT', amount: 2_550 },
    ] as const;
    expect(computeBalance(extrato)).toBe(1_007_450);
    expect(computeBalance(extrato, 10_000)).toBe(1_017_450);
    expect(computeBalance([])).toBe(0);
  });
});
