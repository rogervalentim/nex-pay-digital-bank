import type { Cents } from '../types/common';

/**
 * Formatadores e conversores monetários (centavos <-> BRL).
 * Toda a aritmética é feita em inteiros; ponto flutuante só aparece na exibição.
 */

const brlFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const decimalFormatter = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Verdadeiro se o valor é um inteiro seguro (representação válida em centavos). */
export function isValidCents(value: unknown): value is Cents {
  return typeof value === 'number' && Number.isSafeInteger(value);
}

/** Lança `RangeError` se o valor não for um inteiro seguro em centavos. */
export function assertCents(value: number, label = 'valor'): asserts value is Cents {
  if (!isValidCents(value)) {
    throw new RangeError(`${label} deve ser um inteiro em centavos (recebido: ${String(value)})`);
  }
}

/**
 * Formata centavos como moeda brasileira: `150000` → `"R$ 1.500,00"`.
 * O separador entre "R$" e o número é normalizado para espaço comum
 * (o `Intl` usa NBSP, o que dificulta comparação e testes).
 */
export function formatBRL(cents: Cents): string {
  assertCents(cents);
  // `\s` cobre NBSP (U+00A0) e NNBSP (U+202F) usados pelo Intl.
  return brlFormatter.format(cents / 100).replace(/\s/g, ' ');
}

/** Formata centavos sem o símbolo: `150000` → `"1.500,00"`. Útil para máscaras de input. */
export function formatBRLNumber(cents: Cents): string {
  assertCents(cents);
  return decimalFormatter.format(cents / 100);
}

/**
 * Converte reais (decimal) para centavos com arredondamento half-up.
 * Use apenas na fronteira com APIs externas; internamente prefira sempre centavos.
 */
export function reaisToCents(reais: number): Cents {
  if (!Number.isFinite(reais)) throw new RangeError('Valor em reais inválido');
  // toFixed(2) corrige ruído binário (ex: 1.005 * 100 = 100.49999...).
  const cents = Math.round(Number((reais * 100).toFixed(2)));
  assertCents(cents);
  return cents;
}

/** Converte centavos para reais (decimal). Apenas para exibição/integração. */
export function centsToReais(cents: Cents): number {
  assertCents(cents);
  return cents / 100;
}

const BRL_PATTERN = /^(-)?(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/;

/**
 * Converte texto em formato brasileiro para centavos usando apenas aritmética inteira.
 * Aceita: `"R$ 1.500,00"`, `"1500,5"`, `"1.500"`, `"-10,00"`.
 * Retorna `null` para entradas inválidas.
 */
export function parseBRL(input: string): Cents | null {
  const normalized = input.replace(/R\$/gi, '').replace(/\s/g, '');

  const match = BRL_PATTERN.exec(normalized);
  if (!match) return null;

  const [, sign, integerPart = '', fractionPart = ''] = match;
  const reais = Number(integerPart.replace(/\./g, ''));
  const fraction = Number(fractionPart.padEnd(2, '0'));
  const cents = reais * 100 + fraction;

  if (!Number.isSafeInteger(cents)) return null;
  // Evita `-0` em entradas como "-0,00".
  return sign && cents !== 0 ? -cents : cents;
}

/**
 * Máscara de digitação monetária: interpreta os dígitos digitados como centavos.
 * `"150000"` → `150000` (R$ 1.500,00). Ignora qualquer caractere não numérico.
 */
export function centsFromDigits(raw: string): Cents {
  const digits = raw.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
  if (digits.length === 0) return 0;
  const cents = Number(digits);
  return Number.isSafeInteger(cents) ? cents : Number.MAX_SAFE_INTEGER;
}
