import { z } from 'zod';

import { PIX_DESCRIPTION_MAX_LENGTH } from '../constants';
import type { Cents } from '../types/common';
import type { ParsedPixKey } from '../types/pix';
import type { Transaction } from '../types/transaction';
import { parsePixKey, validatePixTransfer, type PixTransferInput } from '../domain/pix';
import { isoDateTimeSchema, positiveCentsSchema } from './common';

export const transactionTypeSchema = z.enum([
  'PIX_IN',
  'PIX_OUT',
  'CONSIGNADO_CREDIT',
  'KYC_BONUS',
]);

/** Validação do documento `transactions/{id}` no Firestore. */
export const transactionSchema = z.object({
  id: z.string().min(1),
  accountId: z.string().min(1),
  type: transactionTypeSchema,
  amount: positiveCentsSchema,
  description: z.string().trim().max(PIX_DESCRIPTION_MAX_LENGTH),
  pixKey: z.string().min(1).optional(),
  counterpartyName: z.string().trim().min(1).optional(),
  createdAt: isoDateTimeSchema,
}) satisfies z.ZodType<Transaction>;

// ─────────────────────── Formulário Pix ─────────────────────────

/** Chave Pix de formulário: valida e normaliza para o formato canônico. */
export const pixKeySchema = z
  .string()
  .trim()
  .min(1, 'Informe a chave Pix')
  .transform((key, ctx) => {
    const parsed = parsePixKey(key);
    if (!parsed) {
      ctx.addIssue({ code: 'custom', message: 'Chave Pix inválida' });
      return z.NEVER;
    }
    return parsed;
  });

export const pixTransferFormSchema = z.object({
  pixKey: pixKeySchema,
  amount: positiveCentsSchema,
  description: z
    .string()
    .trim()
    .max(PIX_DESCRIPTION_MAX_LENGTH, `Máximo de ${PIX_DESCRIPTION_MAX_LENGTH} caracteres`)
    .optional(),
});

export interface PixTransferSchemaContext extends Omit<
  PixTransferInput,
  'amount' | 'pixKey' | 'balance'
> {
  balance: Cents;
}

function isParsedPixKey(value: unknown): value is ParsedPixKey {
  return (
    typeof value === 'object' &&
    value !== null &&
    'value' in value &&
    typeof value.value === 'string'
  );
}

/**
 * Esquema de formulário com as regras de negócio do remetente (saldo, status, limite).
 * Reaproveita `validatePixTransfer` — a regra existe em um único lugar.
 */
export function createPixTransferSchema(context: PixTransferSchemaContext) {
  return pixTransferFormSchema.superRefine((data, ctx) => {
    // Chave inválida: o campo já tem o próprio erro e o Zod entrega um marcador de
    // abortado no lugar da chave normalizada — não há o que validar contra o saldo.
    const pixKey: unknown = data.pixKey;
    if (!isParsedPixKey(pixKey)) return;

    const result = validatePixTransfer({
      ...context,
      pixKey: pixKey.value,
      amount: data.amount,
    });
    if (!result.ok) {
      ctx.addIssue({
        code: 'custom',
        path:
          result.error === 'INVALID_PIX_KEY' || result.error === 'SELF_TRANSFER'
            ? ['pixKey']
            : ['amount'],
        message: result.message,
      });
    }
  });
}

export type PixTransferFormInput = z.input<typeof pixTransferFormSchema>;
export type PixTransferFormData = z.output<typeof pixTransferFormSchema>;
