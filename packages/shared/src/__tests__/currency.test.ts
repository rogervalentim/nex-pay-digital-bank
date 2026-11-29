import { describe, expect, it } from '@jest/globals';

import {
  assertCents,
  centsFromDigits,
  centsToReais,
  formatBRL,
  formatBRLNumber,
  isValidCents,
  parseBRL,
  reaisToCents,
} from '../domain/currency';

const NBSP = String.fromCharCode(0xa0);
const NARROW_NBSP = String.fromCharCode(0x202f);

describe('isValidCents / assertCents', () => {
  it('aceita apenas inteiros seguros', () => {
    expect(isValidCents(0)).toBe(true);
    expect(isValidCents(150000)).toBe(true);
    expect(isValidCents(-100)).toBe(true);
    expect(isValidCents(1.5)).toBe(false);
    expect(isValidCents(Number.NaN)).toBe(false);
    expect(isValidCents(Number.POSITIVE_INFINITY)).toBe(false);
    expect(isValidCents(Number.MAX_SAFE_INTEGER + 1)).toBe(false);
    expect(isValidCents('100')).toBe(false);
  });

  it('assertCents lança RangeError com o rótulo informado', () => {
    expect(() => assertCents(10.5, 'balance')).toThrow(RangeError);
    expect(() => assertCents(10.5, 'balance')).toThrow(/balance/);
    expect(() => assertCents(10)).not.toThrow();
  });
});

describe('formatBRL', () => {
  it.each([
    [150000, 'R$ 1.500,00'],
    [0, 'R$ 0,00'],
    [1, 'R$ 0,01'],
    [99, 'R$ 0,99'],
    [123456789, 'R$ 1.234.567,89'],
  ])('formata %p centavos como %p', (cents, expected) => {
    expect(formatBRL(cents)).toBe(expected);
  });

  it('usa espaço comum (sem NBSP) após o símbolo', () => {
    expect(formatBRL(100)).not.toContain(NBSP);
    expect(formatBRL(100)).not.toContain(NARROW_NBSP);
  });

  it('formata valores negativos', () => {
    expect(formatBRL(-5050)).toBe('-R$ 50,50');
  });

  it('rejeita valores não inteiros', () => {
    expect(() => formatBRL(1.5)).toThrow(RangeError);
    expect(() => formatBRL(Number.NaN)).toThrow(RangeError);
  });

  it('formatBRLNumber omite o símbolo', () => {
    expect(formatBRLNumber(150000)).toBe('1.500,00');
    expect(formatBRLNumber(5)).toBe('0,05');
  });
});

describe('parseBRL', () => {
  it.each([
    ['R$ 1.500,00', 150000],
    [`R$${NBSP}1.500,00`, 150000],
    ['1500,5', 150050],
    ['1500,05', 150005],
    ['1.500', 150000],
    ['1500', 150000],
    ['0,01', 1],
    ['-10,00', -1000],
    ['1.234.567,89', 123456789],
  ])('converte %p para %p centavos', (input, expected) => {
    expect(parseBRL(input)).toBe(expected);
  });

  it.each(['', 'abc', '10,999', '1.50,00', '1,500.00', '10,', ',50', 'R$', '1.5000'])(
    'retorna null para entrada inválida %p',
    (input) => {
      expect(parseBRL(input)).toBeNull();
    },
  );

  it('não retorna -0 para "-0,00"', () => {
    expect(Object.is(parseBRL('-0,00'), 0)).toBe(true);
  });

  it('retorna null para valores acima do inteiro seguro', () => {
    expect(parseBRL('99999999999999999999,00')).toBeNull();
  });

  it('faz round-trip com formatBRL', () => {
    for (const cents of [0, 1, 99, 150000, 123456789]) {
      expect(parseBRL(formatBRL(cents))).toBe(cents);
    }
  });
});

describe('reaisToCents / centsToReais', () => {
  it('converte reais em centavos corrigindo ruído de ponto flutuante', () => {
    expect(reaisToCents(1500)).toBe(150000);
    expect(reaisToCents(19.99)).toBe(1999);
    expect(reaisToCents(0.1 + 0.2)).toBe(30);
    expect(reaisToCents(1.005)).toBe(101);
    expect(reaisToCents(-2.5)).toBe(-250);
  });

  it('rejeita valores não finitos', () => {
    expect(() => reaisToCents(Number.NaN)).toThrow(RangeError);
    expect(() => reaisToCents(Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });

  it('converte centavos em reais', () => {
    expect(centsToReais(150050)).toBe(1500.5);
    expect(() => centsToReais(1.5)).toThrow(RangeError);
  });
});

describe('centsFromDigits', () => {
  it.each([
    ['150000', 150000],
    ['R$ 1.500,00', 150000],
    ['000123', 123],
    ['0', 0],
    ['', 0],
    ['abc', 0],
  ])('interpreta %p como %p centavos', (raw, expected) => {
    expect(centsFromDigits(raw)).toBe(expected);
  });

  it('satura em MAX_SAFE_INTEGER para entradas gigantes', () => {
    expect(centsFromDigits('9'.repeat(30))).toBe(Number.MAX_SAFE_INTEGER);
  });
});
