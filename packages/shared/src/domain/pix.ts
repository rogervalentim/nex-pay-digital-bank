import type { Cents, Result } from '../types/common';
import type { ParsedPixKey, PixKeyType } from '../types/pix';
import type { AccountStatus } from '../types/user';
import { isValidCents } from './currency';
import {
  formatCNPJ,
  formatCPF,
  isValidCNPJ,
  isValidCPF,
  maskCPF,
  onlyDigits,
  sanitizeCNPJ,
} from './documents';

/**
 * Validação de chaves Pix e regras de transferência.
 */

const EMAIL_PATTERN =
  /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;
const EVP_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
/** Formato DICT: +55 + DDD + número (fixo 8 ou celular 9 dígitos). */
const PHONE_PATTERN = /^\+55[1-9]{2}(9\d{8}|[2-5]\d{7})$/;
const EMAIL_MAX_LENGTH = 77;

/**
 * Identifica e normaliza uma chave Pix.
 *
 * Regras de desambiguação:
 * - contém `@` → e-mail (minúsculo);
 * - UUID v4 → EVP (chave aleatória, minúsculo);
 * - começa com `+` → telefone (formato `+55DDDNÚMERO`);
 * - 11 dígitos válidos como CPF → CPF;
 * - 14 caracteres válidos como CNPJ (numérico ou alfanumérico) → CNPJ.
 *
 * Telefones devem ser informados com `+55` para não colidirem com CPF.
 */
export function parsePixKey(rawKey: string): ParsedPixKey | null {
  const key = rawKey.trim();
  if (key.length === 0) return null;

  if (key.includes('@')) {
    const email = key.toLowerCase();
    return email.length <= EMAIL_MAX_LENGTH && EMAIL_PATTERN.test(email)
      ? { type: 'EMAIL', value: email }
      : null;
  }

  const lower = key.toLowerCase();
  if (EVP_PATTERN.test(lower)) return { type: 'EVP', value: lower };

  if (key.startsWith('+')) {
    const phone = `+${onlyDigits(key)}`;
    return PHONE_PATTERN.test(phone) ? { type: 'PHONE', value: phone } : null;
  }

  const digits = onlyDigits(key);
  if (digits.length === 11 && /^[\d.\-\s]+$/.test(key) && isValidCPF(digits)) {
    return { type: 'CPF', value: digits };
  }

  const cnpj = sanitizeCNPJ(key);
  if (cnpj.length === 14 && isValidCNPJ(cnpj)) return { type: 'CNPJ', value: cnpj };

  return null;
}

export function isValidPixKey(rawKey: string): boolean {
  return parsePixKey(rawKey) !== null;
}

/** Valida a chave contra um tipo esperado (ex: quando o usuário escolhe o tipo na UI). */
export function isValidPixKeyOfType(rawKey: string, expected: PixKeyType): boolean {
  return parsePixKey(rawKey)?.type === expected;
}

// ─────────────────────── Transferência Pix ──────────────────────

/**
 * Exibição de uma chave já normalizada. Com `{ masked: true }`, o CPF é parcialmente
 * ocultado (padrão de comprovantes Pix).
 */
export function formatPixKey(key: ParsedPixKey, options: { masked?: boolean } = {}): string {
  switch (key.type) {
    case 'CPF':
      return options.masked ? maskCPF(key.value) : formatCPF(key.value);
    case 'CNPJ':
      return formatCNPJ(key.value);
    case 'PHONE': {
      const national = key.value.slice(3);
      const ddd = national.slice(0, 2);
      const number = national.slice(2);
      const split = number.length - 4;
      return `+55 (${ddd}) ${number.slice(0, split)}-${number.slice(split)}`;
    }
    default:
      return key.value;
  }
}

export type PixTransferErrorCode =
  | 'ACCOUNT_NOT_APPROVED'
  | 'INVALID_PIX_KEY'
  | 'SELF_TRANSFER'
  | 'INVALID_AMOUNT'
  | 'AMOUNT_ABOVE_LIMIT'
  | 'INSUFFICIENT_BALANCE';

export const PIX_TRANSFER_ERROR_MESSAGES: Readonly<Record<PixTransferErrorCode, string>> = {
  ACCOUNT_NOT_APPROVED: 'Sua conta ainda não está liberada para transferências.',
  INVALID_PIX_KEY: 'Chave Pix inválida.',
  SELF_TRANSFER: 'Não é possível enviar um Pix para uma chave da própria conta.',
  INVALID_AMOUNT: 'Informe um valor maior que zero.',
  AMOUNT_ABOVE_LIMIT: 'O valor excede o limite por transação.',
  INSUFFICIENT_BALANCE: 'Saldo insuficiente para esta transferência.',
};

export interface PixTransferInput {
  /** Saldo atual do remetente em centavos. */
  balance: Cents;
  /** Valor da transferência em centavos. */
  amount: Cents;
  pixKey: string;
  /** Status da conta do remetente; se informado, exige `APPROVED`. */
  accountStatus?: AccountStatus;
  /** Chaves Pix da própria conta (normalizadas ou não) para bloquear autotransferência. */
  ownPixKeys?: readonly string[];
  /** Limite opcional por transação em centavos. */
  maxAmountPerTransaction?: Cents;
}

export interface ValidatedPixTransfer {
  pixKey: ParsedPixKey;
  amount: Cents;
  balanceAfter: Cents;
}

function fail(error: PixTransferErrorCode): Result<never, PixTransferErrorCode> {
  return { ok: false, error, message: PIX_TRANSFER_ERROR_MESSAGES[error] };
}

/**
 * Valida uma transferência Pix antes da persistência: status da conta, formato da chave,
 * valor positivo inteiro, limite por transação e disponibilidade de saldo.
 */
export function validatePixTransfer(
  input: PixTransferInput,
): Result<ValidatedPixTransfer, PixTransferErrorCode> {
  if (input.accountStatus !== undefined && input.accountStatus !== 'APPROVED') {
    return fail('ACCOUNT_NOT_APPROVED');
  }

  const pixKey = parsePixKey(input.pixKey);
  if (!pixKey) return fail('INVALID_PIX_KEY');

  const isOwnKey = (input.ownPixKeys ?? []).some((own) => parsePixKey(own)?.value === pixKey.value);
  if (isOwnKey) return fail('SELF_TRANSFER');

  if (!isValidCents(input.amount) || input.amount <= 0) return fail('INVALID_AMOUNT');

  if (input.maxAmountPerTransaction !== undefined && input.amount > input.maxAmountPerTransaction) {
    return fail('AMOUNT_ABOVE_LIMIT');
  }

  if (!isValidCents(input.balance) || input.amount > input.balance) {
    return fail('INSUFFICIENT_BALANCE');
  }

  return {
    ok: true,
    value: { pixKey, amount: input.amount, balanceAfter: input.balance - input.amount },
  };
}
