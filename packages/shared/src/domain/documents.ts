/**
 * Validadores matemáticos de documentos brasileiros (CPF e CNPJ).
 */

/** Remove tudo que não for dígito. */
export function onlyDigits(value: string): string {
  return value.replace(/\D/g, '');
}

// ───────────────────────────── CPF ─────────────────────────────

/** Normaliza um CPF (com ou sem máscara) para 11 dígitos. */
export function sanitizeCPF(cpf: string): string {
  return onlyDigits(cpf);
}

function cpfCheckDigit(digits: readonly number[], weightStart: number): number {
  const sum = digits.reduce((acc, digit, index) => acc + digit * (weightStart - index), 0);
  const remainder = (sum * 10) % 11;
  return remainder === 10 ? 0 : remainder;
}

/**
 * Valida um CPF pelo algoritmo módulo 11 da Receita Federal.
 * Aceita entrada com ou sem máscara; rejeita sequências repetidas (ex: 111.111.111-11).
 */
export function isValidCPF(cpf: string): boolean {
  const clean = sanitizeCPF(cpf);
  if (clean.length !== 11 || /^(\d)\1{10}$/.test(clean)) return false;

  const digits = Array.from(clean, Number);
  const firstCheck = cpfCheckDigit(digits.slice(0, 9), 10);
  const secondCheck = cpfCheckDigit(digits.slice(0, 10), 11);

  return firstCheck === digits[9] && secondCheck === digits[10];
}

/** Formata 11 dígitos como `000.000.000-00`. Retorna a entrada sanitizada se incompleta. */
export function formatCPF(cpf: string): string {
  const clean = sanitizeCPF(cpf);
  if (clean.length !== 11) return clean;
  return clean.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');
}

/** Mascara o CPF para exibição pública: `***.456.789-**`. */
export function maskCPF(cpf: string): string {
  const clean = sanitizeCPF(cpf);
  if (clean.length !== 11) return clean;
  return `***.${clean.slice(3, 6)}.${clean.slice(6, 9)}-**`;
}

// ───────────────────────────── CNPJ ────────────────────────────

/**
 * Normaliza um CNPJ para 14 caracteres (maiúsculos, sem pontuação).
 * Suporta o CNPJ alfanumérico (IN RFB nº 2.229/2024): 12 posições [0-9A-Z] + 2 DV numéricos.
 */
export function sanitizeCNPJ(cnpj: string): string {
  return cnpj.toUpperCase().replace(/[^0-9A-Z]/g, '');
}

const CNPJ_WEIGHTS_FIRST = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] as const;
const CNPJ_WEIGHTS_SECOND = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] as const;

function cnpjCheckDigit(chars: string, weights: readonly number[]): number {
  let sum = 0;
  for (let i = 0; i < weights.length; i++) {
    // Valor do caractere = código ASCII - 48 (dígitos 0-9 => 0-9; letras A-Z => 17-42).
    sum += (chars.charCodeAt(i) - 48) * (weights[i] ?? 0);
  }
  const remainder = sum % 11;
  return remainder < 2 ? 0 : 11 - remainder;
}

/** Valida um CNPJ (numérico ou alfanumérico) pelo algoritmo módulo 11. */
export function isValidCNPJ(cnpj: string): boolean {
  const clean = sanitizeCNPJ(cnpj);
  if (!/^[0-9A-Z]{12}\d{2}$/.test(clean) || /^(.)\1{13}$/.test(clean)) return false;

  const firstCheck = cnpjCheckDigit(clean, CNPJ_WEIGHTS_FIRST);
  const secondCheck = cnpjCheckDigit(clean, CNPJ_WEIGHTS_SECOND);

  return firstCheck === Number(clean[12]) && secondCheck === Number(clean[13]);
}

/** Formata como `00.000.000/0000-00`. Retorna a entrada sanitizada se incompleta. */
export function formatCNPJ(cnpj: string): string {
  const clean = sanitizeCNPJ(cnpj);
  if (clean.length !== 14) return clean;
  return clean.replace(/^(.{2})(.{3})(.{3})(.{4})(.{2})$/, '$1.$2.$3/$4-$5');
}

// ───────────────────────────── CEP ─────────────────────────────

/** Normaliza CEP para 8 dígitos. */
export function sanitizeCEP(cep: string): string {
  return onlyDigits(cep);
}

export function isValidCEP(cep: string): boolean {
  return /^\d{8}$/.test(sanitizeCEP(cep));
}

/** Formata como `00000-000`. */
export function formatCEP(cep: string): string {
  const clean = sanitizeCEP(cep);
  if (clean.length !== 8) return clean;
  return `${clean.slice(0, 5)}-${clean.slice(5)}`;
}

// ─────────────────────────── Telefone ──────────────────────────

/**
 * Valida telefone brasileiro (somente dígitos, sem +55): DDD (11-99) + 8 dígitos (fixo)
 * ou 9 + 8 dígitos (celular).
 */
export function isValidBrazilianPhone(phone: string): boolean {
  return /^[1-9]{2}(9\d{8}|[2-5]\d{7})$/.test(onlyDigits(phone));
}
